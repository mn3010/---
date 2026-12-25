import { expect, test } from '@playwright/test'
import { readdir, stat } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'

const origin = 'https://nekokan.test'
const subdirectory = '/portfolio/nekokan/'
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const demoKey = 'nekokan-demo-ranking'
const realKey = 'nekokan-ranking'
const legacyEntry = { id: 'old-score', name: 'きゅうきろく', score: 100, createdAt: 1, answer: 1, actual: 8, difference: 7 }

async function serveBuild(page, mount, { simulateSensor = false } = {}) {
  const files = new Set(await readdir(dist, { recursive: true }))
  const missingFiles = []
  const requestedImages = new Set()
  const apiCalls = []

  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()

    if (url.pathname.startsWith('/api/')) {
      apiCalls.push([request.method(), url.pathname + url.search])
      if (!simulateSensor) return route.fulfill({ status: 503 })

      const status = url.pathname === '/api/status'
      return route.fulfill({ json: {
        contact: false,
        button_b: false,
        count: status ? 8 : 0,
        recording: true,
        connected: status,
        uptime_ms: 0,
        expected_devices: Number(url.searchParams.get('players')),
      } })
    }

    const relativePath = url.pathname === mount ? 'index.html' : url.pathname.slice(mount.length)
    if (url.pathname.startsWith(mount) && files.has(relativePath.split('/').join(sep))) {
      const path = resolve(dist, relativePath)
      if (request.resourceType() === 'image') requestedImages.add(path)
      return route.fulfill({ path })
    }

    missingFiles.push(url.pathname)
    return route.fulfill({ status: 404 })
  })

  // 通信速度に左右されず、要求された画像の合計サイズを検査する。
  async function imageBytes() {
    const images = await Promise.all([...requestedImages].map(file => stat(file)))
    return images.reduce((sum, file) => sum + file.size, 0)
  }
  return { apiCalls, missingFiles, imageBytes }
}

async function enterAnswer(page, name, answer) {
  const button = label => page.getByRole('button', { name: label, exact: true })
  await expect(page.locator('.name-value')).toBeEmpty()
  for (const kana of name) await button(`${kana}を入力`).click()
  await button('けってい').click()
  await expect(page.locator('.answer-value')).toBeEmpty()
  for (const digit of String(answer)) await button(`${digit}を入力`).click()
  await button('決定').click()
  await expect(page.getByRole('heading', { name: /けっかはっぴょう/ })).toBeVisible()
}

async function openRanking(page, name) {
  await page.getByRole('button', { name: /ランキングをみる/ }).click()
  await expect(page.getByRole('heading', { name: /ランキング/ })).toBeVisible()
  await expect(page.locator('.my-ranking .ranking-name')).toContainText(name)
}

async function resetGame(page) {
  await page.getByRole('button', { name: 'ネコカン君を押してスタートにもどる' }).click()
  await expect(page.getByRole('button', { name: 'ひとりであそぶ' })).toBeEnabled()
}

function rankingRecords(page, key) {
  return page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey) ?? '[]'), key)
}

test('サブディレクトリ配信で演出付きのデモが完走し、実機APIを呼ばない', async ({ page }) => {
  const { apiCalls, missingFiles, imageBytes } = await serveBuild(page, subdirectory)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const demoUrl = `${origin}${subdirectory}?demo=1`
  await page.goto(demoUrl)
  await page.evaluate(({ key, entry }) => localStorage.setItem(key, JSON.stringify([entry])), {
    key: demoKey, entry: legacyEntry,
  })
  await expect(page.locator('.start-nekokankun')).toHaveJSProperty('complete', true)
  await expect(page.locator('.start-nekokankun')).not.toHaveJSProperty('naturalWidth', 0)

  const manifestUrl = new URL(await page.locator('link[rel="manifest"]').getAttribute('href'), demoUrl)
  const manifest = await page.evaluate(async url => (await fetch(url)).json(), manifestUrl.href)
  expect(new URL(manifest.start_url, manifestUrl).pathname).toBe(subdirectory)
  expect(new URL(manifest.scope, manifestUrl).pathname).toBe(subdirectory)
  const iconUrl = new URL(manifest.icons[0].src, manifestUrl)
  expect(await page.evaluate(async url => (await fetch(url)).ok, iconUrl.href)).toBe(true)

  await page.waitForLoadState('networkidle')
  expect(await imageBytes()).toBeLessThan(500_000)

  const leaf = page.waitForResponse(response => response.url() === `${origin}${subdirectory}leaf-green.webp`)
  await page.getByRole('button', { name: 'ひとりであそぶ' }).click()
  expect((await leaf).ok()).toBe(true)
  await expect(page.locator('.wind-transition')).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  expect(await imageBytes()).toBeLessThan(1_000_000)
  await enterAnswer(page, 'ねこ', 5)
  const actual = Number((await page.locator('.answer-actual strong').textContent()).replace('こ', ''))
  expect(actual).toBeGreaterThanOrEqual(3)
  expect(actual).toBeLessThanOrEqual(12)
  const score = Math.round((100 * Math.min(5, actual)) / Math.max(5, actual))
  await expect(page.locator('.match-rate')).toHaveText(`${score}%`)
  await openRanking(page, 'ねこ')
  await expect(page.locator('.ranking-name')).toHaveText([/ねこ/])
  await expect(page.locator('.my-ranking .ranking-score')).toHaveText(`${score}てん`)
  await page.waitForLoadState('networkidle')
  expect(await imageBytes()).toBeLessThan(2_000_000)
  const saved = await rankingRecords(page, demoKey)
  expect(saved).toEqual([legacyEntry, expect.objectContaining({ name: 'ねこ', answer: 5, actual, score, scoreRule: 'prediction' })])
  expect(await rankingRecords(page, realKey)).toEqual([])

  await resetGame(page)
  await expect(page).toHaveURL(demoUrl)
  expect(await rankingRecords(page, demoKey)).toEqual(saved)
  expect(apiCalls).toEqual([])
  expect(missingFiles).toEqual([])
})

test('保存容量超過でも今回の順位を表示し、リセット後に再プレイできる', async ({ page }) => {
  const { apiCalls } = await serveBuild(page, subdirectory)
  const savedEntry = { id: 'previous-demo', name: 'まえのきろく', score: 0, createdAt: 1, scoreRule: 'prediction' }
  await page.addInitScript(({ key, entry }) => {
    localStorage.setItem(key, JSON.stringify([entry]))
    const setItem = Storage.prototype.setItem
    window.rejectRankingWrites = true
    Storage.prototype.setItem = function (storageKey, value) {
      if (storageKey === key && window.rejectRankingWrites) {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError')
      }
      return setItem.call(this, storageKey, value)
    }
  }, { key: demoKey, entry: savedEntry })

  await page.goto(`${origin}${subdirectory}?demo=1`)
  await page.getByRole('button', { name: 'ふたりであそぶ' }).click()
  await enterAnswer(page, 'ねこ', 5)
  await openRanking(page, 'ねこ')
  await expect(page.getByRole('alert')).toContainText('ランキングを保存できませんでした')
  await expect(page.locator('.ranking-name')).toHaveText([/ねこ/, 'まえのきろく'])
  expect(await rankingRecords(page, demoKey)).toEqual([savedEntry])
  await resetGame(page)

  await page.evaluate(() => { window.rejectRankingWrites = false })
  await page.getByRole('button', { name: 'ひとりであそぶ' }).click()
  await enterAnswer(page, 'とら', 8)
  await openRanking(page, 'とら')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.ranking-name')).toHaveText([/とら/, 'まえのきろく'])
  expect((await rankingRecords(page, demoKey)).map(entry => entry.name)).toEqual(['まえのきろく', 'とら'])
  expect(apiCalls).toEqual([])
})

test('保存領域へのアクセスが拒否されてもランキングからリセットできる', async ({ page }) => {
  const { apiCalls } = await serveBuild(page, subdirectory)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage access denied', 'SecurityError') },
    })
  })

  await page.goto(`${origin}${subdirectory}?demo=1`)
  await page.getByRole('button', { name: 'ひとりであそぶ' }).click()
  await enterAnswer(page, 'ねこ', 5)
  await openRanking(page, 'ねこ')
  await expect(page.getByRole('alert')).toContainText('ランキングを保存できませんでした')
  await resetGame(page)
  expect(apiCalls).toEqual([])
})

test('実機モードで新しい点数を保存し、旧記録とデモの記録を順位から除外する', async ({ page }) => {
  const { apiCalls, missingFiles } = await serveBuild(page, '/', { simulateSensor: true })
  const demoEntry = { id: 'previous-demo', name: 'デモ', score: 100, createdAt: 1, scoreRule: 'prediction' }

  await page.goto(`${origin}/`)
  await page.evaluate(entries => {
    for (const [key, entry] of entries) localStorage.setItem(key, JSON.stringify([entry]))
  }, [[demoKey, demoEntry], [realKey, legacyEntry]])
  await page.getByRole('button', { name: 'ふたりであそぶ' }).click()
  await enterAnswer(page, 'ねこ', 5)
  await expect(page.locator('.answer-actual strong')).toHaveText('8こ')
  await expect(page.locator('.match-rate')).toHaveText('63%')
  await openRanking(page, 'ねこ')
  await expect(page.locator('.ranking-name')).toHaveText([/ねこ/])
  await expect(page.locator('.my-ranking .ranking-score')).toHaveText('63てん')
  expect(await rankingRecords(page, realKey)).toEqual([
    legacyEntry,
    expect.objectContaining({ name: 'ねこ', answer: 5, actual: 8, score: 63, scoreRule: 'prediction' }),
  ])
  expect(await rankingRecords(page, demoKey)).toEqual([demoEntry])
  await resetGame(page)

  expect(apiCalls).toEqual([
    ['POST', '/api/start?players=2'],
    ['GET', '/api/status'],
    ['POST', '/api/reset'],
  ])
  expect(missingFiles).toEqual([])

  await page.goto(`${origin}/?admin=1`)
  await expect(page.getByText('保存済み体験記録：2件')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSVをダウンロード' }).click()
  const [header, oldRow, newRow] = (await text(await (await download).createReadStream())).split('\r\n')
  expect(header).toMatch(/,"採点ルール"$/)
  expect(oldRow).toMatch(/,"100","1","8","7","旧ルール"$/)
  expect(newRow).toMatch(/,"63","5","8","3","予想の正確さ"$/)
})
