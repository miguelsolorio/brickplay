import { chromium } from 'playwright'
import { setURL } from '../src/routes.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1420, height: 900 } })
  const url = process.env.APP_URL || 'http://localhost:5173/'
  if (url.startsWith('file:')) await p.context().setOffline(true)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  const choices = p.locator('#highlightGrid button:not(#disableHighlight)')
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('brickplay:10317:v1')))
  const frame = async () =>
    createHash('sha256')
      .update(
        await p
          .locator('#stage canvas')
          .first()
          .evaluate((c) => c.toDataURL()),
      )
      .digest('hex')
  await p.goto(setURL(url, '10317', { page: 90, highlights: true }).href)
  await p.waitForSelector('#highlightGrid canvas')
  p.setDefaultTimeout(7000)
  assert.equal(await choices.count(), 11)
  const exportStyle = await p.addStyleTag({
    content:
      'dialog.highlights{width:1370px} .highlights #content{padding:0} #highlightGrid{padding:20px;background:white;gap:14px} #highlightGrid strong{font-size:15px} #highlightGrid small{font-size:13px}',
  })
  await p.locator('#highlightGrid').screenshot({ path: 'output/Brickplay-Highlights.png' })
  await exportStyle.evaluate((el) => el.remove())
  const position = await p.locator('#timeline').inputValue()
  const frames = new Set()
  // Test Pulse rings last so we can check its animation.
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 9]) {
    if (i) await p.keyboard.press('h')
    await choices.nth(i).click()
    await p.waitForTimeout(170)
    const stored = await saved()
    assert.equal(stored.highlight, true)
    assert.equal(stored.highlightStyle, i)
    assert.equal(await p.locator('#timeline').inputValue(), position)
    frames.add(await frame())
  }
  assert.equal(frames.size, 11)
  await p.waitForTimeout(400)
  assert(!frames.has(await frame()), 'Pulse rings animate')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForTimeout(90)
  const still = await frame()
  await p.waitForTimeout(300)
  assert.equal(await frame(), still)
  await p.locator('#highlights').click()
  await p.locator('#disableHighlight').click()
  assert.equal((await saved()).highlight, false)
  await p.setViewportSize({ width: 375, height: 740 })
  await p.locator('#highlights').click()
  assert(await p.locator('#highlightGrid').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(await p.locator('#disableHighlight').getAttribute('aria-pressed'), 'true')
  assert.match(await choices.nth(10).innerText(), /Green glow/)
  await choices.nth(10).click()
  await p.goto(url)
  await p.waitForSelector('#loading', { state: 'hidden', timeout: 15000 })
  await p.keyboard.press('h')
  assert.equal(await choices.nth(10).getAttribute('aria-pressed'), 'true')
  await p.keyboard.press('Escape')
  await p.keyboard.press('v')
  await p.waitForTimeout(350)
  await p.keyboard.press('h')
  await p.waitForSelector('#highlightGrid canvas')
  assert.match(await p.locator('#highlightCaption').innerText(), /Example/)
  assert.deepEqual(errors, [])
  console.log(
    '11 distinct highlights, timeline stability, pulse motion preferences, disabling, mobile selection, saved choice and finished model passed.',
  )
} finally {
  await browser.close()
}
