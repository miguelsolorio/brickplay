import { chromium } from 'playwright'
import { setURL } from '../src/routes.js'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('tmp', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = process.env.APP_URL || 'http://localhost:5173/'
try {
  const p = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  if (url.startsWith('file:')) await p.context().setOffline(true)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(6000)
  const wait = () => p.waitForTimeout(320)
  const button = () => p.textContent('#back')
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('brickplay:10317:v1')))
  const hash = () =>
    p.evaluate(async () =>
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(document.querySelector('#stage canvas').toDataURL()),
          ),
        ),
      ).join('-'),
    )
  const seek = (n) =>
    p.locator('#timeline').evaluate((el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input'))
    }, n)
  await p.goto(url)
  await p.waitForSelector('#loading', { state: 'hidden' })
  await wait()
  const opening = await hash()
  const library = p.locator('#library')
  await library.locator('img').evaluate((img) => img.decode())
  for (const target of ['img', '#buildTitle', '.badge', 'svg']) {
    await library.locator(target).click()
    assert(await p.isVisible('#buildPicker'))
    assert.equal(await p.isVisible('#modal'), false)
    assert.equal(
      await p.locator('#books .current img').getAttribute('src'),
      await library.locator('img').getAttribute('src'),
    )
    await p.keyboard.press('Escape')
    assert.equal(await p.isVisible('#buildPicker'), false)
  }
  assert.equal(await button(), 'Start build')
  await p.click('#zoomOut')
  await p.click('#back')
  await p.waitForTimeout(270)
  await p.click('#back')
  await wait()
  assert.equal(await button(), 'Back to build')
  assert.equal(await p.getAttribute('#play', 'data-playing'), 'false')
  assert.equal(await hash(), opening)
  await p.click('#back')
  await seek(305.5)
  await p.click('#manual')
  await p.click('#zoomIn')
  await wait()
  const before = await read()
  assert(before.guideCamera && before.manual)
  const build = await hash()
  await p.screenshot({ path: 'tmp/finished-build.jpg' })
  await p.keyboard.press('v')
  await wait()
  assert.equal(await hash(), opening)
  assert.equal(await p.isVisible('#guide'), false)
  await p.keyboard.press('v')
  await wait()
  assert.equal(await hash(), build)
  assert.equal(await p.isVisible('#guide'), true)
  assert.equal(before.position, (await read()).position)
  for (const width of [320, 390, 720, 900]) {
    await p.setViewportSize({ width, height: 810 })
    await wait()
    assert.equal(await button(), 'Finished model')
    assert(await p.isVisible('#back'))
    assert(await library.isVisible())
    assert(await p.locator('#buildTitle').evaluate((el) => el.clientHeight === el.scrollHeight))
    assert(await p.evaluate(() => document.querySelector('header').scrollWidth <= innerWidth))
    if (width === 390) await p.screenshot({ path: 'tmp/finished-mobile.jpg' })
    await p.click('#back')
    assert.equal(await button(), 'Back to build')
    await p.click('#back')
    assert.equal(await p.isVisible('#guide'), true)
  }
  await p.setViewportSize({ width: 1200, height: 800 })
  if (url.startsWith('file:')) await p.goto('about:blank')
  await p.goto(setURL(url, '10317', { finished: true }).href)
  await p.waitForSelector('#loading', { state: 'hidden' })
  await wait()
  assert.equal(await hash(), opening)
  await p.mouse.click(526, 490)
  await p.waitForSelector('#inspector')
  await p.click('#back')
  await p.waitForSelector('#inspector', { state: 'hidden' })
  await wait()
  assert.equal(await hash(), opening)
  await p.click('#back')
  assert.equal((await read()).position, before.position)
  assert.deepEqual(errors, [])
  console.log(
    'Finished model matches the opening view. Playback, camera, page, manual, inspection and mobile checks passed.',
  )
} finally {
  await browser.close()
}
