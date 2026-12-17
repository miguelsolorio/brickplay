import { chromium } from 'playwright'
import { setURL } from '../src/routes.js'
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
mkdirSync('tmp', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const url = process.env.APP_URL || 'http://localhost:5173/'
const errors = []
async function load(viewport, page, touch = false) {
  const p = await browser.newPage({ viewport, hasTouch: touch })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  if (url.startsWith('file:')) await p.context().setOffline(true)
  p.setDefaultTimeout(6000)
  await p.goto(page ? setURL(url, '10317', { page }).href : url)
  await p.waitForSelector('#loading', { state: 'hidden' })
  return p
}
const read = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('brickplay:10317:v1')))
const hash = (p) =>
  p.evaluate(async () => {
    const pixels = document.querySelector('#stage canvas').toDataURL()
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pixels))
    return Array.from(new Uint8Array(digest)).join('-')
  })
const pause = async (p) => p.waitForTimeout(1050)
const close = async (p) => {
  await p.keyboard.press('Escape')
  await p.waitForSelector('#inspector', { state: 'hidden' })
  await p.waitForTimeout(250)
}
const drag = async (p, button = 'left') => {
  await p.mouse.move(570, 333)
  await p.mouse.down({ button })
  await p.mouse.move(648, 367, { steps: 6 })
  await p.mouse.up({ button })
  await p.waitForTimeout(250)
}
async function pick(p, touch = false) {
  const r = await p.locator('#stage canvas').boundingBox()
  for (const [x, y] of [
    [0.5, 0.5],
    [0.5, 0.43],
    [0.52, 0.59],
    [0.44, 0.5],
    [0.55, 0.55],
    [0.4, 0.4],
    [0.5, 0.65],
    [0.63, 0.45],
    [0.47, 0.61],
  ]) {
    await (touch
      ? p.touchscreen.tap(r.x + r.width * x, r.y + r.height * y)
      : p.mouse.click(r.x + r.width * x, r.y + r.height * y))
    if (await p.isVisible('#inspector')) return
  }
  await p.screenshot({ path: 'tmp/failed-inspect.jpg' })
  throw Error('No part picked')
}
try {
  const p = await load({ width: 1200, height: 800 })
  const original = await hash(p)
  await p.mouse.click(526, 490)
  await p.waitForSelector('#inspector')
  await pause(p)
  assert.match(await p.textContent('#inspectName'), /Tyre/)
  assert.equal(await p.textContent('#inspectCount'), 'Part 1 of 2')
  await p.screenshot({ path: 'tmp/inspect-wheel.png' })
  const exploded = await hash(p)
  await p.mouse.click(503, 346)
  assert.equal(await p.textContent('#inspectCount'), 'Part 2 of 2')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.textContent('#inspectCount'), 'Part 1 of 2')
  await p.click('#assemble')
  await p.waitForTimeout(470)
  assert.equal(await p.inputValue('#spread'), '0')
  assert.notEqual(await hash(p), exploded)
  await p.click('#explode')
  await p.click('#solo')
  assert.equal(await p.isVisible('#spread'), false)
  await p.click('#inspectNext')
  await drag(p)
  await p.mouse.wheel(0, 160)
  await close(p)
  assert.equal((await read(p)).previewCamera, null)
  assert.equal(await hash(p), original)
  console.log('Wheel, isolation, separation, selection and exact preview restoration pass')
  await p.close()
  const q = await load({ width: 1200, height: 800 }, 231)
  await drag(q)
  assert(!(await q.isVisible('#inspector')))
  await drag(q, 'right')
  await q.mouse.wheel(0, 120)
  await q.waitForTimeout(300)
  const before = await read(q)
  assert(before.guideCamera?.eye)
  const build = await hash(q)
  await pick(q)
  await pause(q)
  await drag(q)
  await q.click('#zoomIn')
  await q.click('#reset')
  await q.click('#leaveInspect')
  await q.waitForSelector('#inspector', { state: 'hidden' })
  await q.waitForTimeout(220)
  const after = await read(q)
  assert.equal(before.position, after.position)
  for (const property of ['eye', 'target'])
    for (let i = 0; i < 3; i++)
      assert(Math.abs(before.guideCamera[property][i] - after.guideCamera[property][i]) < 1e-7)
  assert.equal(build, await hash(q))
  await q.click('#manual')
  await q.click('#reset')
  await q.click('#play')
  await q.waitForTimeout(320)
  await pick(q)
  const frozen = await q.inputValue('#timeline')
  await pause(q)
  assert.equal(await q.getAttribute('#play', 'data-playing'), 'false')
  await close(q)
  assert.equal(await q.inputValue('#timeline'), frozen)
  assert(await q.isVisible('#guide'))
  console.log('Held view, paused playback and manual restoration pass')
  await q.close()
  const m = await load({ width: 390, height: 844 }, undefined, true)
  await pick(m, true)
  await pause(m)
  await m.screenshot({ path: 'tmp/inspect-mobile.png' })
  assert(await m.evaluate(() => document.querySelector('#inspector').scrollWidth <= innerWidth))
  await m.tap('#leaveInspect')
  await m.waitForSelector('#inspector', { state: 'hidden' })
  console.log('Touch inspection passes')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
