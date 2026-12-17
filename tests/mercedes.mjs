import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { compile } from '../src/timeline.js'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const book = read('public/library.json').find((entry) => entry.id === '42171')
const root = 'public/sets/42171/'
const pages = read(root + 'build.json')
const { ticks, bricks, visible } = compile(pages)
const { items, colors } = read(root + 'parts.json')

assert.equal(book.mode, '3d')
assert.ok(book.guided && existsSync(root + 'thumb/' + book.cover + '.webp'))
assert.deepEqual([book.first, book.last, book.end, book.bags], [1, 344, 344, 12])
assert.equal(pages.length, book.last)
const bagPages = [13, 54, 81, 110, 147, 170, 194, 223, 252, 288, 308, 335]
for (const [i, row] of pages.entries()) {
  assert.deepEqual([row.page, row.sourceBook, row.sourcePage], [i + 1, 1, i + 13])
  assert.equal(row.bag, bagPages.filter((p) => p <= row.sourcePage).length)
  assert.equal(row.pieces, row.events.flatMap((e) => e.parts).length)
  assert.ok(row.start < row.end)
  if (existsSync(root + 'pages'))
    for (const dir of ['pages', 'thumb'])
      assert.ok(existsSync(root + dir + '/' + row.page + '.webp'))
}
assert.deepEqual(
  pages.flatMap((p) => p.steps),
  Array.from({ length: 461 }, (_, i) => i + 1),
)
assert.deepEqual(
  bagPages.map((_, i) => pages.filter((p) => p.bag === i + 1).reduce((n, p) => n + p.pieces, 0)),
  [176, 113, 170, 140, 119, 136, 144, 148, 144, 93, 132, 125],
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

// The formed axle must meet both sockets and pass through the top of the centre support.
const halo = bricks.find((b) => b.n === 425)
assert.equal(halo.id, 'w14-halo.dat')
const fit = read(root + 'fit-review.json')
assert.deepEqual(
  fit.adj.filter(([a]) => a[3] === halo.id).map(([, b]) => b[1]),
  [398, 408, 415],
)
assert.ok(!fit.clashes.some(([, , , a, b]) => [a[3], b[3]].includes(halo.id)))
const point = ({ matrix: m }, y, z) => [0, 4, 8].map((i) => m[i + 1] * y + m[i + 2] * z + m[i + 3])
const hole = point(
  bricks.find((b) => b.n === 408),
  0,
  40,
)
const apex = point(halo, -17.32036, 140.71776)
assert.ok(hole.every((v, i) => Math.abs(v - apex[i]) < 0.01))

// The final assembly joins four complete wheels at the same ride height.
const wheels = ticks.find((t) => t.event.n === 461).moving
assert.equal(wheels.length, 24)
const tyres = wheels.filter((b) => b.id === '4410_raw.dat')
assert.equal(tyres.length, 4)
assert.ok(tyres.every((b) => Math.abs(b.matrix[7] - tyres[0].matrix[7]) < 0.01))
assert.equal(
  new Set(tyres.map((b) => [Math.sign(b.matrix[3]), Math.sign(b.matrix[11])].join())).size,
  4,
)
console.log(
  'Verified Mercedes F1',
  pages.length,
  'pages,',
  bricks.length,
  'parts,',
  ticks.length,
  'moves',
)
