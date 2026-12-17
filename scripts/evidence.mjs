// Render the final pose of every event using the real player and original WebGL canvas.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { compile } from '../src/timeline.js'
import assert from 'node:assert/strict'
const data = compile(JSON.parse(readFileSync('public/build.json')))
mkdirSync('tmp/poses', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 780, height: 734 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.env.APP_URL || 'http://localhost:5173/')
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.click('#settings')
  await page.getByText('Highlight new bricks', { exact: true }).click()
  for (const pg of data.pages) {
    const events = pg.events.map((ev) => [
      ev.n,
      ev.end - pg.start,
      ev.label || ev.action || (ev.join ? 'Attach assembly' : ''),
    ])
    for (const [i, [n, offset]] of events.entries()) {
      const [actual, result] = await page.evaluate(
        ([p, o]) => {
          const set = (id, value) => {
            const slider = document.getElementById(id)
            slider.value = value
            slider.dispatchEvent(new Event('input'))
          }
          if (!document.getElementById('stage').querySelector('canvas'))
            throw Error('Missing renderer')
          set('timeline', p + 0.0001)
          set('local', o)
          const src = document.querySelector('#stage canvas')
          const dest = document.createElement('canvas')
          dest.width = 560
          dest.height = Math.round((src.height * 560) / src.width)
          const ctx = dest.getContext('2d')
          ctx.fillStyle = '#edf0ef'
          ctx.fillRect(0, 0, dest.width, dest.height)
          ctx.drawImage(src, 0, 0, dest.width, dest.height)
          return [
            Number(document.getElementById('page').textContent),
            dest.toDataURL('image/webp', 0.83).split(',')[1],
          ]
        },
        [pg.page, offset],
      )
      assert.equal(pg.page, actual)
      writeFileSync('tmp/poses/' + pg.page + '-' + i + '.webp', Buffer.from(result, 'base64'))
    }
    if (pg.page % 50 === 0) console.log('Captured', pg.page)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
