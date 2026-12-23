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
  { name: '予想と実測が5回で一致すると100％', answer: 5, actual: 5, score: 100, feedback: 'ぴったり！' },
  { name: '予想3回と実測5回は60％', answer: 3, actual: 5, score: 60, feedback: '2こちがい！' },
  { name: '予想5回と実測3回も60％', answer: 5, actual: 3, score: 60, feedback: '2こちがい！' },
  { name: '予想と実測がともに0回なら100％', answer: 0, actual: 0, score: 100, feedback: 'ぴったり！' },
  { name: '予想が0回で実測が4回なら0％', answer: 0, actual: 4, score: 0, feedback: '4こちがい！' },
  { name: '予想が4回で実測が0回なら0％', answer: 4, actual: 0, score: 0, feedback: '4こちがい！' },
  { name: '予想5回と実測8回は62.5％を四捨五入して63％', answer: 5, actual: 8, score: 63, feedback: '3こちがい！' },
  { name: '予想29回と実測200回は14.5％を四捨五入して15％', answer: 29, actual: 200, score: 15, feedback: '171こちがい！' },
  { name: '予想2回と実測3回は67％', answer: 2, actual: 3, score: 67, feedback: '1こちがい！' },
  { name: '予想1回と実測3回は33％', answer: 1, actual: 3, score: 33, feedback: '2こちがい！' },
  { name: '予想と実測が999回で一致すると100％', answer: 999, actual: 999, score: 100, feedback: 'ぴったり！' },
  { name: '実測が回答欄の上限を超えても採点できる', answer: 999, actual: 1200, score: 83, feedback: '201こちがい！' },
]

for (const { name, answer, actual, score, feedback } of scoreCases) {
  test(name, () => {
    const html = renderToStaticMarkup(createElement(ResultScreen, {
      answer,
      actual,
      nickname: 'ねこ',
      onRanking: () => {},
    }))

    const displayedScore = html.match(/<div class="match-rate">(\d+)<span>%<\/span><\/div>/)
    assert.equal(displayedScore?.[1], String(score))
    const difference = html.match(/<p class="difference">([^<]*)<\/p>/)
    assert.ok(difference?.[1].includes(feedback))
  })
}
