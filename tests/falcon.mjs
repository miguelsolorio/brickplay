import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const book = read('public/library.json').find((entry) => entry.id === '75192')
const root = 'public/sets/75192/'
const pages = read(root + 'build.json')
const { ticks, bricks, visible } = compile(pages)
const { items, colors, stickers } = read(root + 'parts.json')
const bags = [20, 77, 82, 116, 143, 164, 198, 226, 256, 291, 316, 335, 358, 372, 388, 403, 432]

assert.equal(book.mode, '3d')
assert.ok(book.guided && existsSync(root + 'thumb/' + book.cover + '.webp'))
assert.deepEqual([book.first, book.last, book.end, book.bags, book.books], [1, 442, 442, 17, 1])
assert.equal(pages.length, book.last)
for (const [i, row] of pages.entries()) {
  assert.deepEqual([row.page, row.sourceBook, row.sourcePage], [i + 1, 1, i + 20])
  assert.equal(row.bag, bags.filter((p) => p <= row.sourcePage).length)
  assert.equal(row.pieces, row.events.flatMap((e) => e.parts).length)
  assert.ok(row.start < row.end)
  if (existsSync(root + 'pages'))
    for (const dir of ['pages', 'thumb'])
      assert.ok(existsSync(root + dir + '/' + row.page + '.webp'))
}
assert.deepEqual(
  pages.flatMap((p) => p.steps),
  Array.from({ length: 1379 }, (_, i) => i + 1),
)
for (const b of bricks) {
  assert.ok(items[b.id] && colors[b.color] && b.matrix.every(Number.isFinite))
  assert.ok(visible(b, ticks[b.tick]) && visible(b, ticks.at(-1)))
}
for (const t of ticks) {
  assert.ok(t.moving.length || t.event.action)
  if (t.join)
    assert.deepEqual(
      t.moving,
      ticks.slice(t.join.start, t.index).flatMap((f) => f.pieces),
    )
}

// The reference splits each engine hose and approximates the curved rings with straight tiles.
assert.equal(bricks.filter((b) => b.n === 394 && b.id.startsWith('ucs-hose-')).length, 6)
assert.equal(bricks.filter((b) => b.id === '27507.dat').length, 32)
assert.equal(bricks.filter((b) => b.n === 726).length, 8)
assert.equal(ticks.find((t) => t.event.n === 150).moving.length, 6 * 62)
const hosts = Object.values(stickers).flatMap(({ id, prints }) =>
  prints.map((d) => [d.sticker, id]),
)
assert.equal(hosts.length, 15)
assert.deepEqual(
  hosts.filter(([n]) => n === 9),
  [
    [9, '16577.dat'],
    [9, '16577.dat'],
  ],
)
assert.equal(hosts.filter(([n, id]) => n === 10 && id === '6191.dat').length, 3)
assert.ok(hosts.some(([n, id]) => n === 11 && id === '6180.dat'))
assert.ok(hosts.some(([n, id]) => n === 12 && id === '90498.dat'))

// The two hinged covers attach to opposing bar clips on the mandibles.
const fit = read(root + 'fit-review.json')
const contacts = fit.adj.filter(
  ([a, b]) => a[1] === 726 && a[3] === '30377.dat' && b[3] === '4735.dat',
)
assert.equal(new Set(contacts.map(([arm]) => arm[2])).size, 4)
assert.equal(new Set(contacts.map(([, bar]) => bar.join('/'))).size, 4)

// Each curved docking port has four dark tan supports under its side slopes.
const supports = fit.adj.filter(
  ([a, b]) => a[1] === 1093 && a[3] === '3004.dat' && b[3] === '24309.dat',
)
assert.equal(new Set(supports.map(([part]) => part[2])).size, 8)
assert.ok(
  !fit.clashes.some(([, , , a, b]) =>
    [a, b].some(([, n, , id]) => n === 1093 && id === '3004.dat'),
  ),
)

console.log(
  'Verified Millennium Falcon',
  pages.length,
  'pages,',
  bricks.length,
  'components,',
  ticks.length,
  'moves',
)
