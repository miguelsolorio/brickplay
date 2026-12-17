import { chromium } from 'playwright'
import { setURL } from '../src/routes.js'
import assert from 'node:assert/strict'

const url = setURL(process.env.APP_URL || 'http://localhost:5173/', '77984', { finished: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  p.setDefaultTimeout(10000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  if (url.protocol === 'file:') await p.context().setOffline(true)
  await p.goto(url.href)
  await p.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  const click = (selector) => p.locator(selector).click()
  const page = async () => Number(await p.locator('#page').innerText())
  const jump = (value) =>
    p.locator('#timeline').evaluate((el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input'))
    }, value)
  const diagram = async (direction, expected) => {
    await click('#modalhead button[aria-label="' + direction + ' diagram"]')
    assert.equal(await page(), expected, direction + ' diagram')
    assert.equal(await p.locator('#large').getAttribute('alt'), 'Manual page ' + expected)
  }
  const waitAt = (n) =>
    p.waitForFunction((n) => +document.querySelector('#page').innerText === n, n)
  const pause = async () => {
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('#play').getAttribute('data-playing'), 'false')
  }
  assert.equal(await p.locator('#name').innerText(), 'Jeep #12')
  const emblems = []
  for (const n of [158, 175]) {
    await jump(n + 0.22)
    const logo = p.locator('#tray button[aria-label*="door emblem"] img')
    emblems.push(await logo.getAttribute('src'))
  }
  assert.ok(emblems[0] && emblems[0] === emblems[1], 'Both door emblems face the parts camera')
  await jump(203.99)
  await click('#play')
  await waitAt(204)
  await pause()
  await click('#speed')
  await p.locator('#menu button').filter({ hasText: /^20×/ }).click()
  for (const [id, first, last] of [
    [12, 286, 310],
    [10, 311, 329],
    [29, 330, 351],
    [18, 330, 351],
  ]) {
    await jump(284.9)
    await click('#play')
    await p.waitForFunction(() => document.querySelector('#play').dataset.playing === 'false')
    assert.equal(await page(), 285)
    await p
      .locator('#tray .finish')
      .filter({ hasText: '#' + id })
      .click()
    await waitAt(first)
    await pause()
    await jump(last + 0.96)
    await click('#play')
    await waitAt(352)
    await pause()
    await click('#manual')
    await click('#expand')
    await diagram('Previous', last)
    await diagram('Next', 352)
    await click('#close')
    await click('#manual')
    await click('#prev')
    assert.equal(await page(), last)
    await click('#next')
    assert.equal(await page(), 352)
    await click('#back')
    assert.equal(await p.locator('#name').innerText(), 'Jeep #' + id)
    await click('#back')
    if (id === 29 || id === 18) {
      await jump(339.99)
      const decal = p.locator('#tray button[aria-label*="Fleet number"]').first()
      assert.match(await decal.getAttribute('aria-label'), new RegExp('Fleet number ' + id + '$'))
      await decal.click()
      assert.match(await p.locator('#content').innerText(), new RegExp('Part jpnumber' + id))
      await click('#close')
    }
    console.log('Route', id, 'passed')
  }
  await jump(285.5)
  for (const [width, height] of [
    [390, 844],
    [320, 740],
    [740, 380],
    [840, 1180],
    [1360, 860],
  ]) {
    await p.setViewportSize({ width, height })
    for (const manual of [false, true]) {
      if (manual) await click('#manual')
      const visible = await p.locator('#tray .finish').evaluateAll((buttons) =>
        buttons.map((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        }),
      )
      assert.deepEqual(
        visible,
        [true, true, true, true],
        width + '×' + height + ' manual=' + manual,
      )
      if (manual) {
        await p.locator('#expand').click({ trial: true })
        await click('#manual')
      }
    }
  }
  await jump(372.93)
  await click('#play')
  await p.waitForFunction(() => document.querySelector('#play').dataset.playing === 'false')
  assert.equal(await page(), 372)
  assert.deepEqual(errors, [])
  if (url.protocol !== 'file:') {
    const fault = await browser.newPage()
    fault.setDefaultTimeout(15000)
    fault.on('pageerror', (e) => errors.push(e.message))
    const fallback = async (file) =>
      fault.route(
        '**/' + file,
        (route) =>
          route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<!doctype html><title>Brickplay</title>',
          }),
        { times: 1 },
      )
    await fallback('library.json')
    await fault.goto(url.href)
    for (const [failed, next] of [
      ['library.json', 'build.json'],
      ['build.json', 'parts.json'],
      ['parts.json', 'mesh.pack'],
      ['mesh.pack', null],
    ]) {
      const retry = fault.locator('#loading button')
      await retry.waitFor()
      const message = await fault.locator('#loading').innerText()
      assert.ok(message.includes(failed) && message.includes('HTML'), message)
      if (next) await fallback(next)
      await retry.click()
    }
    await fault.locator('#loading').waitFor({ state: 'hidden' })
    assert.equal(await fault.locator('#name').innerText(), 'Jeep #12')
    assert.deepEqual(errors, [])
    console.log('Recovered from HTML fallbacks for all four assets')
  }
} finally {
  await browser.close()
}
