import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readRoute, setURL, sitePath } from '../src/routes.js'

const base = 'https://miguelsolorio.com' + sitePath
const books = JSON.parse(readFileSync('dist/site/library.json'))
assert.ok(books.some((book) => book.id === '10293'), 'Santa’s Visit missing from published catalog')
const images = new Set()
for (const { id, title, first } of books) {
  const url = setURL(base, id)
  assert.equal(url.href, base + 'set/' + id + '/')
  assert.equal(readRoute(url).id, id)
  assert.equal(setURL(base + 'set/10317/?page=99', id).href, url.href)
  assert.equal(setURL(url, id, { finished: true }).href, url.href + '?view=finished')
  assert.ok(readRoute(setURL(url, id, { finished: true })).finished)
  const deep = setURL(url, id, { page: first, highlights: true })
  assert.equal(deep.href, url.href + '?page=' + first + '&highlights=1')
  for (const link of [
    deep,
    new URL(base + '#/set/' + id + '/page/' + first + '/highlights'),
    setURL('file:///Brickplay.html', id, { page: first, highlights: true }),
    setURL('http://localhost:5173/', id, { page: first, highlights: true }),
  ]) {
    assert.deepEqual(readRoute(link), { id, page: first, finished: false, highlights: true })
  }

  // A crawler sees the initial HTML only. Duplicate default tags can override a set's card.
  const html = readFileSync('dist/site/set/' + id + '/index.html', 'utf8').split('</head>')[0]
  function meta(key) {
    const matches = [
      ...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"\s*\/>/g),
    ].filter(([, name]) => name === key)
    assert.equal(matches.length, 1, id + ' ' + key)
    return matches[0][2]
  }
  assert.equal(meta('og:url'), url.href)
  assert.ok(meta('og:title').includes(title) && meta('og:title').includes(id))
  assert.equal(meta('twitter:title'), meta('og:title'))
  assert.equal(meta('og:image'), base + 'social/' + id + '.jpg')
  assert.equal(meta('twitter:image'), meta('og:image'))
  assert.equal(meta('twitter:image:alt'), meta('og:image:alt'))
  assert.equal(meta('og:image:width'), '1200')
  assert.equal(meta('og:image:height'), '630')
  const data = readFileSync('dist/site/social/' + id + '.jpg')
  assert.equal(data.readUInt16BE(0), 0xffd8)
  images.add(createHash('sha256').update(data).digest('hex'))
}
assert.equal(images.size, books.length)
console.log('Verified distinct social cards and deep links for', books.length, 'sets')
