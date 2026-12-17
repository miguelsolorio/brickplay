import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'
import { inspectionTree } from '../src/inspect.js'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const book = read('public/library.json').find((entry) => entry.id === '77984')
assert.equal(book.mode, '3d')
const pages = read('public/sets/77984/build.json')
const parts = read('public/sets/77984/parts.json').items
const data = compile(pages, '12')
const endOf = (p) => data.ticks[data.page(p).end - 1]
// The emblem belongs to a ten-piece panel inside the first door.
const emblem = data.bricks.find((b) => b.n === 186)
const door = inspectionTree(emblem, data.bricks, data)
assert.equal(door.bricks.length, 26)
assert.deepEqual(door.children.map((node) => node.bricks.length), [14, 10, 2])
assert.deepEqual(door.children.flatMap((node) => node.bricks), door.bricks)
const panel = door.children[1]
assert.ok(panel.bricks.includes(emblem))
assert.deepEqual(panel.children.flatMap((node) => node.bricks), panel.bricks)
assert.ok(panel.children.every((node) => node.bricks.length === 1))
const partial = panel.bricks.slice(0, 4)
assert.deepEqual(inspectionTree(emblem, partial, data).bricks, partial)
assert.equal(pages.length, 364)
for (const [i, pg] of pages.entries()) {
  assert.equal(pg.page, i + 9)
  assert.equal(pg.sourceBook, pg.page < 204 ? 1 : 2)
  assert.equal(pg.sourcePage, pg.page < 204 ? pg.page : pg.page - 202)
  assert.ok(pg.start < pg.end)
  assert.deepEqual(pg.events.map((ev) => ev.n).filter(Boolean), pg.steps)
}
for (const [start, end, first, last] of [
  [9, 283, 1, 429],
  [286, 310, 430, 466],
  [311, 329, 430, 461],
  [330, 351, 430, 459],
  [352, 366, 1, 40],
  [367, 372, 1, 6],
]) {
  assert.deepEqual(
    pages.filter((p) => p.page >= start && p.page <= end).flatMap((p) => p.steps),
    Array.from({ length: last - first + 1 }, (_, i) => i + first),
  )
}
assert.equal(endOf(203).event.n, 263)
assert.equal(data.ticks[endOf(203).index + 1].event.n, 264)
for (const b of data.bricks) {
  assert.ok(parts[b.id], b.id)
  assert.equal(b.matrix.length, 12)
  assert.ok(b.matrix.every(Number.isFinite))
  if (/^jp(mark|number|plate)29/.test(b.id)) assert.ok(parts[b.id.replace('29', '18')])
}
for (const t of data.ticks) {
  const id = 'page ' + t.pg.page + ' step ' + t.event.n
  assert.ok(t.moving.length || t.event.action, id)
  if (t.join) {
    assert.equal(t.pieces.length, 0, id + ' attaches only previously built parts')
    assert.ok(Number.isInteger(t.join.start), id)
    assert.ok(
      t.moving.every((b) => b.tick >= t.join.start && b.tick < t.index),
      id,
    )
  }
  assert.ok(
    data.bricks.some((b) => data.visible(b, t)),
    id,
  )
  assert.ok(
    t.pieces.every((b) => data.visible(b, t)),
    id,
  )
}
assert.equal(endOf(226).moving.length, 15)
assert.deepEqual(
  data.ticks.filter((t) => t.event.n === 408).map((t) => t.pieces.map((b) => b.id)),
  [
    ['11090.dat', '36752a.dat'],
    ['11090.dat', '36752a.dat'],
  ],
)
assert.ok(data.bricks.some((b) => b.p === 362 && b.n === 29 && b.id === 'jparrow.dat'))
assert.ok(endOf(362).moving.some((b) => b.id === 'jparrow.dat'))
for (const [id, [first, last]] of Object.entries(book.editions)) {
  data.state.edition = id
  const final = data.bricks.filter((b) => data.visible(b, endOf(372), true))
  assert.equal(
    new Set(final.map((b) => [b.id, ...b.matrix].join())).size,
    final.length,
    'Duplicate placement in Jeep #' + id,
  )
  const route = final.filter((b) => b.edition)
  assert.ok(route.length > 0)
  assert.ok(
    route.every((b) => b.p >= first && b.p <= last),
    id,
  )
  assert.equal(
    final.some((b) => b.n === 410),
    id !== '10',
  )
  assert.equal(
    final.some((b) => b.id === 'jproof.dat'),
    id === '12',
  )
  assert.ok(final.some((b) => b.p === 368))
  assert.ok(final.some((b) => b.p === 365))
  assert.ok(final.some((b) => b.p === 9))
}
console.log('Jeep playback verified across two books and four finishes')

// Check the assembled positions independently of the timeline and animations.
// Translations in the MPD are in LDraw units, with negative Y pointing up.
function placements(step, id, count) {
  const matches = data.bricks.filter((b) => b.p < 284 && b.n === step && b.id === id + '.dat')
  assert.equal(matches.length, count, 'step ' + step + ' part ' + id)
  return matches.map((b) => b.matrix)
}

// Match the local socket and ball centers, including the small angle of each tie rod.
function point(m, x, y, z) {
  return [0, 4, 8].map((i) => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3])
}
const lowerArms = placements(55, '31794', 2)
const links = placements(63, '32005', 2)
const towballs = placements(63, '2736', 2)
const [rack] = placements(63, '87761', 1)
for (const step of [56, 58]) {
  const [hub] = placements(step, '15460', 1)
  const [upper] = placements(step, '31794', 1)
  const side = Math.sign(hub[11])
  const sameSide = (m) => Math.sign(m[11]) === side
  const lower = lowerArms.find(sameSide)
  const link = links.find(sameSide)
  const ball = towballs.find(sameSide)
  assert.deepEqual(point(upper, 0, 0, -80), point(hub, 0, -20, 0))
  assert.deepEqual(point(lower, 0, 0, -80), point(hub, 0, 20, 0))
  assert.deepEqual(point(ball, 10, 0, 0), point(rack, -40 * side, 0, 0))
  assert.deepEqual(point(link, 0, 0, 0), point(ball, -12, 0, 0))
  const target = point(hub, 0, 0, -20)
  const end = point(link, 0, 0, 100)
  assert.ok(Math.hypot(...end.map((n, i) => n - target[i])) < 0.03, 'Steering link meets the hub')
}

// Both roll cages share the hinges in step 159. Each rear support folds
// at two click hinges, with the gray pair connected by a 2L axle.
function samePivot(a, b) {
  assert.ok(Math.hypot(...a.map((v, i) => v - b[i])) < 0.01, 'Hinge centers must coincide')
}
const mounts = placements(159, '30383', 2)
for (const firstPage of [300, 343]) {
  const frame = data.bricks.filter((b) => b.p >= firstPage && b.p <= firstPage + 6)
  for (const side of [-1, 1]) {
    const hinges = (id) =>
      frame
        .filter((b) => b.id === id + '.dat' && Math.sign(b.matrix[11]) === side)
        .map((b) => point(b.matrix, 0, 0, -10))
    const forks = hinges('57360')
    const fingers = hinges('53923')
    assert.equal(forks.length, 3)
    assert.equal(fingers.length, 2)
    const mount = mounts.find((m) => Math.sign(m[11]) === side)
    samePivot(forks[0], point(mount, 10, -6, 0))
    samePivot(forks[1], fingers[0])
    samePivot(forks[2], fingers[1])
  }
}

const sockets = placements(91, '10247', 6)
for (const [side, step] of [
  [1, 327],
  [-1, 346],
]) {
  for (const bracket of placements(step, '10247', 3)) {
    const opposite = sockets.find((m) => m[3] === bracket[3] && m[11] === bracket[11] - side * 40)
    assert.ok(opposite, 'Running board has a matching chassis bracket')
    assert.equal(bracket[7], opposite[7])
    assert.equal(bracket[2], -opposite[2])
  }
}
for (const step of [185, 214]) {
  const [panel] = placements(step, '49311', 1)
  assert.equal(panel[4], -1, 'Turn the panel sideways before mounting the door')
  const [decal] = placements(step + 1, 'jpcrest' + (step + 1), 1)
  assert.equal(Math.sign(panel[11]), Math.sign(decal[11]))
  assert.ok(Math.abs(decal[11] - panel[11]) < 12)
}
for (const back of placements(397, '11203', 2)) {
  assert.ok(back[7] < -48, 'Seat back sits above the base')
}
const [axle] = placements(102, '59426', 1)
const tires = placements(427, '32019', 5)
const rims = placements(427, '86652', 5)
const hubs = placements(428, '57520', 5)
for (const [i, tire] of tires.entries()) {
  assert.deepEqual(tire, rims[i])
  assert.equal(tire[7], hubs[i][7])
  if (tire[11] === 0) {
    assert.equal(tire[7], axle[7])
    assert.equal(tire[11], axle[11])
    assert.equal(tire[11], hubs[i][11])
  } else {
    assert.equal(tire[3], hubs[i][3])
    assert.equal(Math.sign(tire[11]), Math.sign(hubs[i][11]))
  }
}
