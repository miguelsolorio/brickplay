import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'

const read = (path) => JSON.parse(readFileSync('public/' + path))
const sets = read('library.json').filter((book) => book.id === '10293')
assert.equal(sets.length, 1)
const [book] = sets
assert.equal(book.cover, 'finished')
assert.deepEqual([book.books, book.bags, book.first, book.last], [2, 9, 1, 202])
const pages = read('sets/10293/build.json')
const { bricks, ticks } = compile(pages)
assert.equal(bricks.length, 1480)
assert.equal(pages.length, 202)
const figures = []
let steps = 0
let pieces = 0
for (const [i, row] of pages.entries()) {
  const p = i + 1
  assert.deepEqual(
    [row.page, row.sourceBook, row.sourcePage],
    [p, p <= 35 ? 1 : 2, p <= 35 ? p + 2 : p - 31],
  )
  const components = row.events.flatMap((event) => event.parts).length
  const linked = row.events.flatMap((event) => event.linked ?? []).length
  assert.equal(row.pieces, components)
  assert.equal(row.physicalPieces ?? row.pieces, components - linked)
  for (const event of row.events) {
    if (event.n) {
      steps++
      pieces += event.parts.length - (event.linked?.length ?? 0)
    } else if (event.parts.length) {
      figures.push([p, event.parts.length])
      assert.equal(event.placeOn, book.last)
    }
  }
}
assert.deepEqual(figures, [
  [1, 12],
  [36, 11],
  [107, 9],
  [188, 12],
])
assert.equal(steps, 299)
assert.equal(pieces, 1421)
const pairs = ticks
  .filter((t) => t.event.n && t.pieces.length > 1)
  .map((t) => t.pieces.map((b) => b.id).join('+'))
assert.equal(pairs.length, 15)
assert.equal(pairs.filter((pair) => pair === '2429.dat+2430.dat').length, 14)
assert.deepEqual(
  pairs.filter((pair) => pair.startsWith('54929')),
  ['54929c01.dat+54931.dat'],
)
console.log('Santa’s Visit verified across 202 pages, 299 steps and 15 linked assemblies')
