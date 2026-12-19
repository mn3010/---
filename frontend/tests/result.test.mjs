import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let ResultScreen

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    appType: 'custom',
    server: { middlewareMode: true, ws: false },
  })
  const resultModule = await vite.ssrLoadModule('/src/pages/Result.tsx')
  ResultScreen = resultModule.default
})

after(async () => {
  await vite?.close()
})

const scoreCases = [
  { name: '予想と実測が一致しても8本を基準にする', answer: 5, actual: 5, score: 63, feedback: 'ぴったり！' },
  { name: '予想が異なっても同じ実測値なら同じスコア', answer: 3, actual: 5, score: 63, feedback: '2こちがい！' },
  { name: '0回の接触は0％', answer: 0, actual: 0, score: 0, feedback: 'ぴったり！' },
  { name: '予想が0回でも接触4回は50％', answer: 0, actual: 4, score: 50, feedback: '4こちがい！' },
  { name: '接触1回は12.5％を四捨五入して13％', answer: 4, actual: 1, score: 13, feedback: '3こちがい！' },
  { name: '仮データroundedでは接触3回で38％', answer: 2, actual: 3, score: 38, feedback: '1こちがい！' },
  { name: '接触7回は100％に届かない', answer: 7, actual: 7, score: 88, feedback: 'ぴったり！' },
  { name: '接触8回で100％', answer: 8, actual: 8, score: 100, feedback: 'ぴったり！' },
  { name: '接触9回は7回と同じ88％', answer: 8, actual: 9, score: 88, feedback: '1こちがい！' },
  { name: '接触10回は75％', answer: 8, actual: 10, score: 75, feedback: '2こちがい！' },
  { name: '接触16回で0％になる', answer: 8, actual: 16, score: 0, feedback: '8こちがい！' },
  { name: '接触17回でもマイナスにならない', answer: 8, actual: 17, score: 0, feedback: '9こちがい！' },
]

for (const { name, answer, actual, score, feedback } of scoreCases) {
  test(name, () => {
    const html = renderToStaticMarkup(createElement(ResultScreen, {
      answer,
      actual,
      nickname: 'ねこ',
      onRanking: () => {},
    }))

    const contactRate = html.match(/<div class="match-rate">(\d+)<span>%<\/span><\/div>/)
    assert.equal(contactRate?.[1], String(score))
    const difference = html.match(/<p class="difference">([^<]*)<\/p>/)
    assert.ok(difference?.[1].includes(feedback))
  })
}
