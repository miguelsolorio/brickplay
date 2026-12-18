/** Capture the complete assembly in a separate view with the network disabled. */
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const [id, destination] = process.argv.slice(2)
const url = pathToFileURL(resolve('output/Brickplay.html'))
url.hash = '/set/' + id + '/finished'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url.href, { timeout: 90000 })
  await page.waitForSelector('#loading', { state: 'hidden' })
  await page.locator('#stage canvas').first().waitFor({ state: 'visible' })
  await page.waitForTimeout(800)
  assert.equal(await page.isVisible('#guide'), false)
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(500)
    await page.screenshot({ path: resolve(destination, 'finished-' + width + '.jpg'), quality: 93 })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
