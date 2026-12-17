import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(process.env.APP_URL || 'http://localhost:5173/')
  await page.waitForSelector('#loading', { state: 'hidden' })
  const click = (id) => page.locator('#' + id).click({ timeout: 4000 })
  const playing = () => page.locator('#play').getAttribute('data-playing')
  const pos = () => page.locator('#timeline').inputValue()
  await click('speed')
  await page.getByText('20×', { exact: true }).click()
  for (const [n, key, width] of [
    [12, '', 1280],
    [147, 'Space', 820],
    [202, 'Escape', 390],
    [268, '', 1024],
  ]) {
    await page.setViewportSize({ width, height: 800 })
    await page.locator('#timeline').evaluate((el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input'))
    }, n)
    await click('play')
    await page.waitForTimeout(900)
    assert.equal(await playing(), 'true')
    if (key) await page.keyboard.press(key)
    else {
      const r = await page.locator('#play').boundingBox()
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2)
      await page.mouse.down()
      assert.equal(await playing(), 'false')
      await page.waitForTimeout(150)
      await page.mouse.up()
    }
    const paused = await pos()
    assert.equal(await playing(), 'false')
    assert(+paused > n + 0.01)
    await page.waitForTimeout(350)
    assert.equal(await pos(), paused)
    await click('play')
    await page.waitForTimeout(220)
    await click('stop')
    assert.equal(await playing(), 'false')
    assert(+(await pos()) < 12.01)
    console.log('20× pause and stop passed', width, key || 'pointer', paused)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
