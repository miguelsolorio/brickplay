// Capture the README views in a fresh browser context without changing user bookmarks.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { setURL } from '../src/routes.js'

const out = 'docs/screenshots'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const url = process.env.APP_URL || pathToFileURL(resolve('output/Brickplay.html')).href
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  if (url.startsWith('file:')) await page.context().setOffline(true)
  const open = async (options) => {
    if (options && url.startsWith('file:')) await page.goto('about:blank')
    await page.goto(options ? setURL(url, '10317', options).href : url)
    await page.waitForSelector('#loading', { state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(350)
  }
  const capture = (name) => page.screenshot({ path: out + '/' + name + '.png' })

  await open()
  await capture('brickplay')
  await page.mouse.click(526, 490)
  await page.waitForSelector('#inspector')
  await page.waitForTimeout(1000)
  await page.click('#inspectOpen')
  assert.match(await page.textContent('#inspectName'), /Tyre/)
  await page.mouse.move(1, 1)
  await page.waitForTimeout(1100)
  await capture('inspection')
  await page.keyboard.press('Escape')

  await page.setViewportSize({ width: 1440, height: 900 })
  await open({ page: 90, highlights: true })
  await page.waitForSelector('#highlightGrid canvas')
  await page.locator('dialog.highlights').screenshot({ path: out + '/highlights.png' })
  await page.locator('#highlightGrid button', { hasText: 'Green glow' }).click()
  await page.mouse.move(1, 1)
  await open({ page: 291 })
  await page.keyboard.press('m')
  await page.waitForSelector('#diagram:visible')
  await page.locator('#diagram').evaluate((img) => img.decode())
  await page.waitForTimeout(350)
  await capture('manual')
  assert.deepEqual(errors, [])
  console.log('Saved Brickplay screenshots in ' + out)
} finally {
  await browser.close()
}
