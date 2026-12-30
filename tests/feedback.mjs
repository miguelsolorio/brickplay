// Run after npm run build:site. Intercept every request, including all Signal writes.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const site = 'https://brickplay.miguelsolorio.com'
const preview = 'https://preview.example'
const endpoint = 'https://api.miguelsolorio.com/brickplay/feedback'
const build = resolve('dist/site')
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const calls = []
const errors = []
let reply = 201
const shots = process.env.BRICKPLAY_REVIEW
if (shots) mkdirSync(shots, { recursive: true })

async function player(width, height, origin = site) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width < 500,
    serviceWorkers: 'block',
  })
  await page.context().addCookies([{ name: 'fixture', value: 'ignored', url: endpoint }])
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const request = route.request()
    if (request.url() === endpoint) {
      const headers = {
        'Access-Control-Allow-Origin': site,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const sent = await request.allHeaders()
      calls.push([request.method(), request.postDataJSON(), sent.cookie, sent.referer])
      if (reply === 'offline') return route.abort()
      if (reply === 'timeout') {
        await new Promise((resolve) => setTimeout(resolve, 6800))
      }
      return route.fulfill({ status: Number(reply) || 201, json: { ok: reply === 201 }, headers })
    }
    const url = new URL(request.url())
    if (
      url.origin !== origin &&
      !request.url().startsWith('https://miguelsolorio.com/projects/brickplay/')
    ) {
      return route.abort()
    }
    const name = url.pathname.replace(/^\/projects\/brickplay\//, '/')
    const path = resolve(build, '.' + name + (name.endsWith('/') ? 'index.html' : ''))
    if (!path.startsWith(build + '/') || !existsSync(path)) return route.abort()
    return route.fulfill({ path, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.goto(origin + '/set/10317/')
  await page.locator('#loading').waitFor({ state: 'hidden' })
  return page
}
async function shot(page, name) {
  if (shots) await page.screenshot({ path: resolve(shots, name + '.png'), animations: 'disabled' })
}
const button = (scope) => scope.getByRole('button', { name: 'Send feedback' })
async function settings(page) {
  await page.locator('#settings').click()
  await button(page.locator('#playbackSettings')).click()
  await page.getByRole('dialog', { name: 'Send feedback' }).waitFor()
  assert.equal(await page.getByRole('checkbox').isChecked(), false)
}

try {
  const previewPage = await player(1080, 720, preview)
  await previewPage.locator('#help').click()
  assert.equal(await button(previewPage).count(), 0)
  await previewPage.close()
  const page = await player(1280, 800)
  await page.locator('#help').click()
  await shot(page, 'help')
  await button(page).click()
  const field = page.getByRole('textbox', { name: 'Message', exact: true })
  const dialog = page.getByRole('dialog', { name: 'Send feedback' })
  const send = button(dialog)
  const status = page.locator('#feedbackStatus')
  assert(await field.evaluate((element) => document.activeElement === element))
  await shot(page, 'desktop')
  await field.fill('   a  ')
  await send.click()
  assert.equal(await field.getAttribute('aria-invalid'), 'true')
  assert.equal(calls.length, 0)
  await field.fill(' A small suggestion. ')
  await field.press('Tab')
  assert(await page.getByRole('checkbox').evaluate((element) => document.activeElement === element))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(calls.length, 0)
  await settings(page)
  assert.equal(await field.inputValue(), '')
  await field.fill('  A small suggestion.  ')
  await send.click()
  await page.getByRole('button', { name: 'Done' }).waitFor()
  assert.deepEqual(calls, [['POST', { message: 'A small suggestion.' }, undefined, undefined]])
  await shot(page, 'success')
  await page.getByRole('button', { name: 'Done' }).click()
  assert(await page.locator('#settings').evaluate((element) => document.activeElement === element))
  await page.locator('#feedback').waitFor({ state: 'detached' })
  await settings(page)
  const message = 'Check this step.\nThe door will not open.'
  await field.fill(message)
  await page.getByRole('checkbox').check()
  for (reply of [429, 503, 'offline', 'timeout']) {
    await send.click()
    if (reply === 'timeout') {
      await status.filter({ hasText: 'Sending' }).waitFor()
      assert(await send.isDisabled())
      assert(!(await field.isEditable()))
    }
    await status.filter({ hasText: reply === 429 ? 'Too many' : 'Couldn’t confirm' }).waitFor()
    assert.equal(await field.inputValue(), message)
    assert(await field.isEditable())
    assert.deepEqual(calls.at(-1), ['POST', { message, set: '10317' }, undefined, undefined])
  }
  assert.equal(calls.length, 5)
  await shot(page, 'failure')
  await page.keyboard.press('Escape')
  await page.locator('#settings').click()
  await page.getByRole('button', { name: 'Help & shortcuts' }).click()
  await page.getByRole('dialog', { name: 'Using Brickplay' }).waitFor()
  await page.close()

  for (const width of [390, 320]) {
    const phone = await player(width, width === 390 ? 844 : 568)
    await settings(phone)
    assert(await phone.locator('#content').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await phone
      .getByRole('textbox', { name: 'Message', exact: true })
      .fill('The door will not open.')
    await phone.getByRole('checkbox').check()
    await shot(phone, 'mobile-' + width)
    await phone.getByRole('button', { name: 'Cancel' }).tap()
    await phone.locator('#modal').waitFor({ state: 'hidden' })
    await phone.close()
  }
  assert.equal(calls.length, 5)
  assert.deepEqual(errors, [])
  console.log('Feedback passed on desktop, 390px and 320px. No real network requests.')
} finally {
  await browser.close()
}
