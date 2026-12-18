// Run from the checkout after staging the set. Check Git's index, not the preview.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { setURL, sitePath } from '../../../src/routes.js'

const [id, mode = 'commit'] = process.argv.slice(2)
assert.ok(id && /^[\w-]+$/.test(id) && id !== '10317', 'Supply an imported set ID')
assert.ok(['commit', 'site', 'live'].includes(mode), 'Use commit, site or live')
const git = (...args) => execFileSync('git', args, { maxBuffer: 100 * 1024 ** 2 })
const indexed = (path) => git('show', ':' + path)
function entry(data) {
  const hits = JSON.parse(data).filter((book) => book.id === id)
  assert.equal(hits.length, 1, 'Missing or duplicate set ' + id)
  return hits[0]
}
const book = entry(indexed('public/library.json'))
assert.equal(book.mode, '3d')
assert.equal(book.cover, 'finished')
const root = 'sets/' + id + '/'
const files = ['build.json', 'parts.json', 'mesh.pack', 'credits.txt', 'thumb/finished.webp']
if (JSON.parse(indexed('public/' + root + 'parts.json')).stickers) files.push('stickers.png')
const paths = files.map((file) => root + file)
assert.equal(
  JSON.parse(indexed('public/' + root + 'build.json')).length,
  book.last - book.first + 1,
)
const tracked = git('ls-files', '-z', '--', 'public/' + root)
  .toString()
  .split('\0')
for (const path of tracked) {
  if (path.endsWith('/thumb/finished.webp')) continue
  assert.doesNotMatch(path, /\/(pages|thumb)\/|\.(pdf|mpd|ldr)$/i, 'Private file in index')
}
if (mode !== 'commit') {
  paths.push('social/' + id + '.jpg')
  const siteBook = entry(readFileSync('dist/site/library.json'))
  assert.deepEqual(siteBook, { ...book, externalManual: true })
  assert.ok(readFileSync('dist/site/set/' + id + '/index.html', 'utf8').includes(siteBook.title))
}
for (const path of paths) {
  const content = indexed('public/' + path)
  assert.ok(
    content.length && content.equals(readFileSync('public/' + path)),
    'Check staged ' + path,
  )
  if (mode !== 'commit')
    assert.ok(content.equals(readFileSync('dist/site/' + path)), 'Stale site ' + path)
}
if (mode === 'live') {
  const base = 'https://miguelsolorio.com' + sitePath
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.url().startsWith(base) && r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const get = async (file) => {
      const response = await page.request.get(base + file)
      assert.ok(response.ok(), 'HTTP ' + response.status() + ' for ' + file)
      return response.body()
    }
    assert.deepEqual(entry(await get('library.json')), { ...book, externalManual: true })
    for (const path of paths) {
      assert.ok((await get(path)).equals(indexed('public/' + path)), 'Live asset mismatch ' + path)
    }
    for (const view of [{ finished: true }, { page: book.first }]) {
      const response = await page.goto(setURL(base, id, view).href, {
        waitUntil: 'domcontentloaded',
      })
      assert.ok(response.ok())
      await page.locator('#loading').waitFor({ state: 'hidden' })
      await page.locator('#stage canvas').first().waitFor({ state: 'visible' })
      assert.ok((await page.title()).includes(book.title))
      await page
        .locator('#library img')
        .first()
        .evaluate((img) => img.decode())
      assert.equal(await page.locator('#timeline').getAttribute('max'), String(book.last + 1))
      if (view.page) assert.equal(await page.locator('#page').textContent(), String(book.first))
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
console.log('Verified', mode, id, book.title, book.revision, paths.length, 'assets')
