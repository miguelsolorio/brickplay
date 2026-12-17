import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'

const load = (path) => JSON.parse(readFileSync(path, 'utf8'))
const book = load('public/library.json').find((entry) => entry.id === '75419')
const pages = load('public/sets/75419/build.json')
const { ticks, bricks, visible } = compile(pages)
const parts = load('public/sets/75419/parts.json').items
assert.equal(book.mode, '3d')
assert.ok(book.guided)
assert.equal(book.last, pages.length)
assert.equal(book.cover, pages.at(-1).page)
let cursor = 0
let bag = 0
const ranges = [
  [19, 239],
  [8, 195],
  [8, 303],
  [8, 223],
  [8, 279],
  [8, 121],
]
for (const [index, [first, last]] of ranges.entries()) {
  for (let n = first; n <= last; n++) {
    const row = pages[cursor++]
    assert.deepEqual([row.page, row.sourceBook, row.sourcePage], [cursor, index + 1, n])
    if (row.bag !== bag) assert.equal(row.bag, ++bag)
    assert.ok(row.start < row.end)
    assert.equal(
      row.pieces,
      row.events.reduce((n, e) => n + e.parts.length, 0),
    )
    assert.deepEqual(row.steps, row.events.map((e) => e.n).filter(Boolean))
    for (const e of row.events) {
      if (row.events.length === 1) continue
      const [x, y, w, h] = e.panel
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.00001 && y + h <= 1.00001)
    }
  }
}
assert.equal(cursor, pages.length)
assert.equal(bag, book.bags)
for (const [section, count] of [
  ['Death Star', 2142],
  ['Imperial shuttle', 113],
  ['Display', 15],
]) {
  const sequence = ticks.filter(
    (t) =>
      t.pg.section === section &&
      t.event.n &&
      t.event.action !== 'Detail' &&
      t.event.start === t.index,
  )
  assert.deepEqual(
    sequence.map((t) => t.event.n),
    Array.from({ length: count }, (_, i) => i + 1),
  )
}
// Nested assemblies must only collect parts from their own section.
for (const t of ticks.filter((t) => t.join)) {
  const start = ticks[t.join.start]
  assert.equal(start.event.n, t.join.from)
  assert.equal(start.pg.section, t.pg.section)
  assert.deepEqual(
    t.moving,
    ticks.slice(start.index, t.index).flatMap((frame) => frame.pieces),
  )
}
const station = (n) => ticks.find((t) => t.pg.section === 'Death Star' && t.event.n === n)
for (const [step, count] of [
  [953, 1],
  [954, 6],
  [961, 10],
  [962, 1],
  [963, 1],
  [1443, 5],
  [2066, 3],
]) {
  assert.equal(station(step).event.parts.length, count)
}
for (let i = 0; i < 4; i++) {
  for (const part of station(28 + i).event.parts) assert.equal(part[13], -240)
  for (const part of station(37 + i).event.parts) assert.equal(part[13], 0)
}
for (const n of [1665, 1666, 1668, 1669]) {
  const pieces = station(n).event.parts
  assert.equal(pieces.length, 35)
  assert.equal(pieces.filter(([id]) => id === '44861.dat').length, 10)
}
for (const n of [1667, 1670]) assert.equal(station(n).pieces[0].id, 'dsrim.dat')
assert.equal(station(1677).join.from, 1644)
assert.equal(station(1677).moving.filter((b) => b.id === 'dsrim.dat').length, 2)
assert.equal(bricks.filter((b) => b.id === '57360.dat' && b.p >= 1251).length, 4)
const startOf = (p) => ticks[pages[p - 1].start]
assert.equal(station(2065).moving.length, 40)
const swing = bricks.filter((b) => [96, 242].includes(b.p))
assert.equal(swing.length, 20)
assert.deepEqual(startOf(1209).moving, swing)
for (const b of swing) {
  assert.ok(!visible(b, startOf(1208), true))
  assert.ok(visible(b, startOf(1209)))
}
const figures = bricks.filter((b) => b.p === 1285)
assert.equal(figures.length, 16)
assert.deepEqual(startOf(1306).moving, figures)
for (const b of figures) {
  assert.ok(!visible(b, startOf(1290), true))
  assert.ok(visible(b, startOf(1306)))
}
for (const b of bricks.filter((b) => b.p === 1259)) {
  assert.ok(!visible(b, startOf(1261), true))
  assert.ok(visible(b, startOf(1307)))
}
// Check the exterior window sequence against book 6, including the two
// lower panels before the remaining ten. These parts must face the camera.
for (const [step, count] of [
  [2099, 3],
  [2100, 1],
  [2101, 6],
  [2102, 30],
]) {
  const row = pages.find((r) => r.steps.includes(step))
  assert.equal(row.sourceBook, 6)
  assert.ok(row.viewDirection[2] < 0)
  assert.equal(row.events.find((e) => e.n === step).parts.length, count)
}
assert.ok(bricks.some((b) => b.id === 'dsplate.dat' && b.p === 1304))
assert.ok(bricks.length > 8000)
assert.ok(pages[0].pieces > 0)
for (const b of bricks) {
  assert.ok(parts[b.id], b.id)
  assert.equal(b.matrix.length, 12)
  assert.ok(b.matrix.every(Number.isFinite))
  assert.ok(visible(b, ticks[b.tick]))
  assert.ok(visible(b, ticks.at(-1), true))
}
for (const t of ticks) {
  assert.ok(t.moving.length || t.event.action, 'Empty move on page ' + t.pg.page)
}
assert.equal(pages[1].events[0].parts.length, 3)
assert.equal(pages[1].events[1].parts.length, 2)
console.log(
  'Death Star verified across',
  book.books,
  'books,',
  bag,
  'bags and',
  pages.length,
  'pages',
)
