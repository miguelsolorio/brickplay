/** Run from Brickplay. Use --stage DIR for a trial or omit it after npm run offline. */
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const args = process.argv.slice(2)
const staged = args[0] === '--stage'
const root = staged ? args.splice(0, 2)[1] : 'public'
assert(root, 'Supply the staged public directory')
const [id, captures] = args
assert(id && id !== '10317' && /^[a-zA-Z0-9_-]+$/.test(id), 'Supply an imported set ID')
const { chromium } = createRequire(resolve('package.json'))('playwright')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const library = read(resolve(root, 'library.json'))
const matches = library.filter((b) => b.id === id)
assert.equal(matches.length, 1, 'Expected one library record for ' + id)
const book = matches[0]
const model = book.mode === '3d'
const base = resolve(root, 'sets', id) + '/'
const build = read(base + 'build.json')
assert.equal(build.length, book.last - book.first + 1)
let parts = 0
for (const [i, row] of build.entries()) {
  assert.equal(row.page, book.first + i)
  const count = row.events.reduce((total, e) => total + e.parts.length, 0)
  assert.equal(row.pieces, count)
  parts += count
  for (const dir of ['pages', 'thumb']) assert(statSync(base + dir + '/' + row.page + '.webp').size)
}
assert.equal(parts > 0, model)
if (captures) mkdirSync(captures, { recursive: true })

const url = staged
  ? new URL(process.env.APP_URL || 'http://127.0.0.1:5173/')
  : pathToFileURL(resolve('output/Brickplay.html'))
const path = '/set/' + id + '/page/' + book.first
if (staged) url.pathname = path
else url.hash = path
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  if (staged) {
    // Only this page sees the staged library. Other tabs keep the installed builds.
    await page.route('**/library.json', (route) => route.fulfill({ json: library }))
    await page.route('**/sets/' + id + '/**', (route) => {
      const path = new URL(route.request().url()).pathname
      const file = resolve(root, '.' + path)
      assert(file.startsWith(base))
      return route.fulfill({ path: file })
    })
  } else await page.context().setOffline(true)
  await page.goto(url.href)
  await page.waitForSelector('#loading', { state: 'hidden', timeout: 30000 })
  if (!staged) {
    const embedded = await page.evaluate(() => {
      const data = document.getElementById('asset:/library.json').textContent
      return JSON.parse(
        new TextDecoder().decode(Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))),
      )
    })
    assert.deepEqual(embedded, library, 'Offline library is stale')
  }
  assert.equal(await page.locator('#buildTitle').textContent(), book.title)
  assert.equal(await page.locator('body').evaluate((e) => e.classList.contains('reading')), !model)
  await page.locator('#stop').click()
  const play = page.locator('#play')
  const progress = page.locator('#timeline')
  const start = await progress.inputValue()
  await play.click()
  await page.waitForFunction((v) => document.getElementById('timeline').value !== v, start, {
    timeout: 8000,
  })
  await page.keyboard.press('Escape')
  assert.equal(await play.getAttribute('data-playing'), 'false')
  if (model) await page.locator('#manual').click()
  const image = page.locator(model ? '#diagram' : '#paper')
  await image.waitFor({ state: 'visible', timeout: 8000 })
  const diagrams = new Set()
  for (const row of build) {
    await progress.evaluate((el, n) => {
      el.value = n + 0.999999
      el.dispatchEvent(new Event('input'))
    }, row.page)
    assert.equal(await page.locator('#page').textContent(), String(row.page))
    const diagram = await image.evaluate(async (img) => {
      await img.decode()
      await new Promise(requestAnimationFrame)
      return img.currentSrc
    })
    assert(diagram && !diagrams.has(diagram), 'Diagram did not advance on page ' + row.page)
    diagrams.add(diagram)
    if (model) {
      const visible = await page
        .locator('#stage canvas')
        .first()
        .evaluate((canvas) => {
          const sample = document.createElement('canvas')
          sample.width = 220
          sample.height = 144
          const ctx = sample.getContext('2d')
          ctx.drawImage(canvas, 0, 0, 220, 144)
          const data = ctx.getImageData(0, 0, 220, 144).data
          let low = 255,
            high = 0
          for (let i = 0; i < data.length; i += 4) {
            low = Math.min(low, data[i], data[i + 1], data[i + 2])
            high = Math.max(high, data[i], data[i + 1], data[i + 2])
          }
          return high - low > 30
        })
      assert(visible, 'Check for blank 3D view on page ' + row.page)
    }
    if (captures) await page.screenshot({ path: resolve(captures, String(row.page) + '.png') })
  }
  assert.deepEqual(errors, [])
  console.log(
    JSON.stringify({
      id,
      mode: book.mode,
      pages: build.length,
      parts,
      offlinePlayback: !staged,
      diagramsDecoded: diagrams.size,
    }),
  )
} finally {
  await browser.close()
}
