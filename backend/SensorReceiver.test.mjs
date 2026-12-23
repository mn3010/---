import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const source = fileURLToPath(new URL('./SensorReceiver.java', import.meta.url))
const executable = process.platform === 'win32' ? '.exe' : ''
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin', 'java' + executable)
  : 'java'
const javac = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, 'bin', 'javac' + executable)
  : 'javac'
let classes

before(async () => {
  classes = await mkdtemp(join(tmpdir(), 'nekocan-test-'))
  await promisify(execFile)(javac, ['-d', classes, source], { timeout: 60_000 })
})

after(async () => {
  if (classes) await rm(classes, { recursive: true, force: true })
})

async function startReceiver(t, ...devices) {
  const server = spawn(java, [
    '-Dnekocan.bindAddress=127.0.0.1', '-Dnekocan.port=0',
    '-cp', classes, 'SensorReceiver', ...devices,
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const closed = new Promise(resolve => server.once('close', resolve))
  t.after(async () => {
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      server.kill()
    }
    await closed
  })

  // Wait until the OS assigns a port to this server.
  let output = ''
  let timeout
  try {
    const port = await new Promise((resolve, reject) => {
      server.stdout.setEncoding('utf8').on('data', chunk => {
        output += chunk
        const match = output.match(/Listening on port (\d+) \(/)
        if (match) resolve(match[1])
      })
      server.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
      server.once('error', reject)
      server.once('close', code => reject(new Error(`SensorReceiver exited (${code}):\n${output}`)))
      timeout = setTimeout(() => reject(new Error(`SensorReceiver did not start:\n${output}`)), 30_000)
    })
    return receiverApi(`http://127.0.0.1:${port}`)
  } finally {
    clearTimeout(timeout)
  }
}

function receiverApi(baseUrl) {
  function request(path, options = {}) {
    return fetch(baseUrl + path, { ...options, signal: AbortSignal.timeout(5_000) })
  }

  return {
    async start(players, expectedStatus = 200) {
      const response = await request(`/api/start?players=${players}`, { method: 'POST' })
      assert.equal(response.status, expectedStatus)
      return expectedStatus === 200 ? response.json() : response.text()
    },

    async getSession() {
      const response = await request('/api/session')
      assert.equal(response.status, 200)
      return response.text()
    },

    async sendCount(device_id, contact_count, session_id) {
      const response = await request('/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id, contact_count, session_id }),
      })
      await response.text()
      return response.status
    },

    async verifyStatus(received, expected, count, ready) {
      const response = await request('/api/status')
      assert.equal(response.status, 200)
      assert.deepEqual(await response.json(), {
        contact: false,
        button_b: false,
        count,
        recording: true,
        connected: ready,
        uptime_ms: 0,
        received_devices: received,
        expected_devices: expected,
      })
    },

    async reset() {
      const response = await request('/api/reset', { method: 'POST' })
      assert.equal(response.status, 200)
      const status = await response.json()
      assert.equal(status.count, 0)
      assert.equal(status.received_devices, 0)
      assert.equal(status.connected, false)
    },
  }
}

test('2台モード', async t => {
  const { getSession, sendCount, verifyStatus, reset, start } = await startReceiver(t)

  await t.test('両方の確定値が届くまで待ち、そろったら合算する', async () => {
    const session = await getSession()
    await verifyStatus(0, 2, 0, false)
    assert.equal(await sendCount('m5-01', 5, session), 200)
    await verifyStatus(1, 2, 5, false)
    assert.equal(await sendCount('m5-02', 3, session), 200)
    await verifyStatus(2, 2, 8, true)
  })

  await t.test('同じ値の再送は加算せず、異なる値の再送は拒否する', async () => {
    await reset()
    const session = await getSession()
    assert.equal(await sendCount('m5-01', 5, session), 200)
    assert.equal(await sendCount('m5-01', 5, session), 200)
    assert.equal(await sendCount('m5-01', 9, session), 409)
    await verifyStatus(1, 2, 5, false)
  })

  await t.test('リセットで途中の計測を消去し、旧セッションからの遅延送信を拒否する', async () => {
    await reset()
    const oldSession = await getSession()
    assert.equal(await sendCount('m5-01', 7, oldSession), 200)
    await reset()

    const session = await getSession()
    assert.notEqual(session, oldSession)
    assert.equal(await sendCount('m5-02', 3, oldSession), 409)
    await verifyStatus(0, 2, 0, false)
    assert.equal(await sendCount('m5-02', 2, session), 200)
    await verifyStatus(1, 2, 2, false)
  })

  await t.test('同時送信をどちらも受理し、0回の報告も1台分として扱う', async () => {
    await reset()
    const session = await getSession()
    const results = await Promise.all([
      sendCount('m5-01', 0, session),
      sendCount('m5-02', 7, session),
    ])
    assert.deepEqual(results, [200, 200])
    await verifyStatus(2, 2, 7, true)
  })

  await t.test('2台から1台に切り替えても前の回数を引き継がず、2台に戻せる', async () => {
    const oldSession = await getSession()
    assert.equal((await start(1)).expected_devices, 1)
    await verifyStatus(0, 1, 0, false)

    const soloSession = await getSession()
    assert.notEqual(soloSession, oldSession)
    assert.equal(await sendCount('m5-02', 7, oldSession), 409)
    assert.equal(await sendCount('m5-01', 3, soloSession), 400)
    assert.equal(await sendCount('m5-02', 4, soloSession), 200)
    await verifyStatus(1, 1, 4, true)

    await start(3, 400)
    assert.equal(await getSession(), soloSession)
    await verifyStatus(1, 1, 4, true)
    assert.equal((await start(2)).expected_devices, 2)
    await verifyStatus(0, 2, 0, false)
    const pairSession = await getSession()
    assert.notEqual(pairSession, soloSession)
    assert.equal(await sendCount('m5-01', 2, pairSession), 200)
    await verifyStatus(1, 2, 2, false)
    assert.equal(await sendCount('m5-02', 3, pairSession), 200)
    await verifyStatus(2, 2, 5, true)
  })
})

for (const [device, other] of [['m5-01', 'm5-02'], ['m5-02', 'm5-01']]) {
  test(`1台モード（${device}）では指定した端末の報告だけを受理する`, async t => {
    const { getSession, sendCount, verifyStatus, start } = await startReceiver(t, device)
    const session = await getSession()
    await verifyStatus(0, 1, 0, false)
    assert.equal(await sendCount(other, 3, session), 400)
    await verifyStatus(0, 1, 0, false)
    assert.equal(await sendCount(device, 5, session), 200)
    await verifyStatus(1, 1, 5, true)
    await start(1)
    assert.equal(await sendCount(device, 2, await getSession()), 200)
    await verifyStatus(1, 1, 2, true)
  })
}
