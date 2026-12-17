import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 680, height: 525 } })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
await page.goto(process.env.APP_URL || 'http://localhost:5173')
await page.waitForSelector('#loading', { state: 'hidden' })
mkdirSync('tmp/screens', { recursive: true })
for (let p = 12; p <= 306; p++) {
  const result = await page.evaluate(async (p) => {
    const range = document.getElementById('timeline')
    range.value = p + 0.999999
    range.dispatchEvent(new Event('input'))
    await new Promise(requestAnimationFrame)
    const dest = document.createElement('canvas')
    dest.width = 150
    dest.height = 90
    const ctx = dest.getContext('2d')
    ctx.drawImage(document.querySelector('#stage canvas'), 0, 0, 150, 90)
    const img = ctx.getImageData(0, 0, 150, 90)
    let pixels = 0
    for (let i = 0; i < img.data.length; i += 4) {
      const [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]]
      if (Math.min(r, g, b) < 201 || Math.max(r, g, b) > 250) pixels++
    }
    return [+document.getElementById('page').textContent, pixels]
  }, p)
  if (result[0] !== p || result[1] < 8) errors.push({ p, result })
  if (p % 25 === 0) console.log('Through page', p)
  if (process.env.SHOTS)
    await page.locator('#stage canvas').screenshot({ path: 'tmp/screens/' + p + '.png' })
}
await browser.close()
assert.deepEqual(errors, [])
console.log('All 295 pages rendered')
