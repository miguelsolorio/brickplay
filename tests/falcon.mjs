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
const atStep = (n) => bricks.filter((b) => b.n === n)
const attachment = (n) => ticks.find((t) => t.event.n === n).moving

// Keep the original booklet estimates independent of the generated timeline.
// Unnumbered figure steps, inspections and joins have no loose-piece callout.
const callouts = readFileSync('data/75192-review.csv', 'utf8').trim().split(/\r?\n/).slice(1)
const placements = pages.flatMap((p) =>
  p.events.filter((e) => e.n && e.parts.length).map((e) => [p, e]),
)
assert.equal(callouts.length, 1266)
assert.equal(placements.length, callouts.length)
let corrected = 0
for (const [i, line] of callouts.entries()) {
  const [pdf, page, bag, step, expected, previous, rendered] = line.split(',').map(Number)
  const [p, e] = placements[i]
  assert.deepEqual([p.sourcePage, p.page, p.bag, e.n], [pdf, page, bag, step])
  assert.equal(e.parts.length, expected, 'Piece count at step ' + step)
  assert.equal(rendered, expected)
  if (previous !== expected) corrected++
}
assert.equal(corrected, 67)

// Verify the actual replacements as well as their counts.
const inventory = (n) =>
  atStep(n)
    .map((b) => b.id + '/' + b.color)
    .sort()
assert.deepEqual(inventory(724), inventory(688))
for (const n of [852, 861, 892, 900])
  assert.deepEqual(inventory(n), ['30166.dat/15', '30166.dat/15', '3623.dat/320', '3623.dat/320'])
for (const [n, qty] of [
  [193, 2],
  [1171, 1],
  [1174, 1],
])
  assert.equal(atStep(n).filter((b) => b.id.startsWith('ucs-73983-')).length, qty)
for (const [n, qty] of [
  [747, 2],
  [1156, 1],
  [1268, 1],
])
  assert.equal(atStep(n).filter((b) => b.id === '26599.dat').length, qty)
assert.equal(atStep(261).filter((b) => b.id === '27263.dat').length, 4)
assert.equal(atStep(266).filter((b) => b.id === '6141.dat').length, 4)
for (const n of [833, 834]) assert.equal(atStep(n).filter((b) => b.id === '85861.dat').length, 1)
assert.equal(atStep(858).filter((b) => b.id === '4477.dat').length, 2)

for (const [n, count] of [
  [147, 6],
  [228, 1],
]) {
  const parts = atStep(n)
  assert.equal(parts.length, count * 4)
  for (let j = 0; j < parts.length; j += 4) {
    const stack = parts.slice(j, j + 4)
    assert.deepEqual(
      stack.map((b) => b.id),
      ['44294.dat', '32123a.dat', '62462.dat', '32123a.dat'],
    )
    const [axle, lower, sleeve, upper] = stack.map((b) => b.matrix)
    for (const m of [lower, sleeve, upper])
      assert.ok(Math.hypot(m[3] - axle[3], m[11] - axle[11]) < 0.01)
    assert.ok(Math.abs(lower[7] - sleeve[7] - 25) < 0.01)
    assert.ok(Math.abs(sleeve[7] - upper[7] - 25) < 0.01)
  }
}
assert.equal(attachment(149).length, 6 * 24)
assert.equal(attachment(150).length, 6 * 63)
assert.equal(attachment(230).length, 24)
assert.equal(attachment(231).length, 63)
assert.equal(attachment(361)[0].n, 328)
assert.equal(attachment(391).length, 2 * 41)
assert.equal(attachment(1207)[0].n, 1136)
assert.equal(attachment(1246)[0].n, 1236)
assert.deepEqual(
  atStep(1201)
    .slice(0, 2)
    .map((b) => b.id),
  ['3024.dat', '11477.dat'],
)
const housing = ['3020.dat', '3022.dat', ...Array(4).fill('11153.dat')]
assert.deepEqual(
  atStep(1326).map((b) => b.id),
  [...housing, ...housing],
)
for (const n of [1148, 1184])
  assert.equal(atStep(n).filter((b) => b.id === '3069bps1.dat').length, 2)

// Multi-piece bodies and preassembled legs enter as one unit per figure.
for (const [page, count] of [
  [82, 2],
  [116, 2],
  [403, 3],
]) {
  const moves = ticks.filter((t) => t.pg.sourcePage === page && !t.event.n)
  assert.deepEqual(
    moves.filter((t) => t.pieces.length > 1).map((t) => t.pieces.length),
    Array(count).fill([3, 5]).flat(),
  )
}
const prints = Object.values(stickers).flatMap(({ id, prints }) =>
  prints.filter((d) => d.factoryPrint).map((d) => [d.factoryPrint, id]),
)
assert.equal(prints.length, 45)
// Both transparent gun windows point their local +Y axis out of the hull.
for (const [index, entry] of Object.entries(stickers)) {
  if (entry.id !== '18675.dat') continue
  const { right, down } = entry.prints[0]
  const m = bricks[index].matrix
  const normalY = down[2] * right[0] - down[0] * right[2]
  assert.ok(normalY * m[5] * m[7] > 0)
}
for (const [key, part, count] of [
  ['dish', '50990b.dat', 1],
  ['hood', '88930.dat', 2],
  ['glass', '18675.dat', 2],
])
  assert.equal(prints.filter(([k, id]) => k === key && id === part).length, count)
for (const [part, count] of [
  ['3960psb', 1],
  ['85984ps1', 4],
  ['14769p06', 3],
  ['30480ps0', 1],
])
  assert.equal(bricks.filter((b) => b.id === part + '.dat').length, count)
const hosts = Object.values(stickers).flatMap(({ id, prints }) =>
  prints.filter((d) => Number.isInteger(d.sticker)).map((d) => [d.sticker, id]),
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
