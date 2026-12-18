// Render in staging first. Install only after the agent reviews the result.
import assert from 'node:assert/strict'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { chromium } from 'playwright'
import { setURL } from '../../../src/routes.js'

const [action, stage, id, option] = process.argv.slice(2)
assert(
  ['cover', 'install'].includes(action) && stage && id && /^[\w-]+$/.test(id) && id !== '10317',
  'Usage: node catalog.mjs cover|install STAGE ID [--replace]',
)
assert(!option || (action === 'install' && option === '--replace'))
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const books = read(join(stage, 'library.json')).filter((book) => book.id === id)
assert.equal(books.length, 1, 'Expected one staged entry')
const [book] = books
assert.equal(book.mode, '3d')
const source = resolve(stage, 'sets', id)
const target = resolve('public/sets', id)
assert.notEqual(source, target, 'Supply a private staging directory')
const rows = read(join(source, 'build.json'))
assert(rows.length && rows.length === book.last - book.first + 1)
const cover = 'thumb/finished.webp'

if (action === 'cover') {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 850 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/library.json', (route) => route.fulfill({ json: books }))
    await page.route('**/sets/' + id + '/**', (route) => {
      const file = resolve(stage, '.' + new URL(route.request().url()).pathname)
      assert(file.startsWith(source + '/'))
      return route.fulfill({ path: file })
    })
    const base = process.env.APP_URL || 'http://127.0.0.1:5173/'
    await page.goto(setURL(base, id, { finished: true }).href)
    await page.locator('#loading').waitFor({ state: 'hidden' })
    const canvas = page.locator('#stage canvas').first()
    await canvas.waitFor({ state: 'visible' })
    assert.equal(await page.locator('#buildTitle').textContent(), book.title)
    await page.addStyleTag({ content: '#stage {position:fixed;inset:0;width:1020px;height:768px}' })
    await page.waitForTimeout(800)
    const image = await canvas.evaluate((element) => {
      const output = document.createElement('canvas')
      output.width = 340
      output.height = 256
      const ctx = output.getContext('2d')
      ctx.drawImage(element, 0, 0, 340, 256)
      const pixels = ctx.getImageData(0, 0, 340, 256).data
      let low = 255,
        high = 0
      for (let i = 0; i < pixels.length; i += 4) {
        low = Math.min(low, pixels[i], pixels[i + 1], pixels[i + 2])
        high = Math.max(high, pixels[i], pixels[i + 1], pixels[i + 2])
      }
      if (high - low < 30) throw new Error('Check for a blank finished model')
      return output.toDataURL('image/webp', 0.92)
    })
    assert.deepEqual(errors, [])
    assert(image.startsWith('data:image/webp;base64,'))
    writeFileSync(join(source, cover), Buffer.from(image.split(',')[1], 'base64'))
    console.log('Review', join(source, cover))
  } finally {
    await browser.close()
  }
} else {
  const catalog = 'public/library.json'
  const original = readFileSync(catalog, 'utf8')
  const library = JSON.parse(original)
  const hits = library.filter((entry) => entry.id === id)
  assert.equal(hits.length, option ? 1 : 0, 'Check ID and intended replacement')
  assert.equal(existsSync(target), !!option, 'Check existing set directory')
  const files = ['build.json', 'parts.json', 'mesh.pack', 'credits.txt', 'fit-review.json', cover]
  if (read(join(source, 'parts.json')).stickers) files.push('stickers.png')
  rows.forEach(({ page }, i) => {
    assert.equal(page, book.first + i)
    files.push('pages/' + page + '.webp', 'thumb/' + page + '.webp')
  })
  mkdirSync('tmp', { recursive: true })
  const temp = mkdtempSync('tmp/catalog-')
  const next = join(temp, 'next')
  for (const dir of ['pages', 'thumb']) mkdirSync(join(next, dir), { recursive: true })
  for (const file of files) {
    const path = join(source, file)
    assert(statSync(path).size, 'Empty ' + file)
    copyFileSync(path, join(next, file))
  }
  book.cover = 'finished'
  if (option) library[library.indexOf(hits[0])] = book
  else library.push(book)
  const updated = join(temp, 'library.json')
  writeFileSync(updated, JSON.stringify(library, null, 1) + '\n')
  writeFileSync(join(temp, 'before.json'), original)
  assert.equal(readFileSync(catalog, 'utf8'), original, 'Catalog changed during installation')
  mkdirSync('public/sets', { recursive: true })
  const old = join(temp, 'previous')
  if (option) renameSync(target, old)
  try {
    renameSync(next, target)
    renameSync(updated, catalog)
  } catch (error) {
    if (!existsSync(next)) renameSync(target, next)
    if (option) renameSync(old, target)
    throw error
  }
  console.log('Installed', id, 'with catalog backup in', temp)
}
