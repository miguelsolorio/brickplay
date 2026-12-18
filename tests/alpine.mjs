import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'

const read = (name) => JSON.parse(readFileSync('public/sets/10325/' + name + '.json'))
const pages = read('build')
const { ticks, bricks, visible } = compile(pages)
assert.equal(pages.length, 234)
assert.equal(bricks.length, 1547)
for (const [i, row] of pages.entries()) {
  const p = i + 1
  assert.deepEqual(
    [row.page, row.sourceBook, row.sourcePage],
    [p, p <= 75 ? 1 : 2, p <= 75 ? p + 7 : p - 71],
  )
  assert.equal(row.pieces, row.events.flatMap((event) => event.parts).length)
}

const origin = (m) => [m[3], m[7], m[11]]
const transform = (m, [x, y, z], w) =>
  [0, 4, 8].map((i) => m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3] * w)
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.001)
const figurePages = [
  [1, '11256', ['30171', '30170']],
  [30, '90541', ['3277']],
  [76, '2514', []],
  [109, '62711', []],
  [126, '21268', []],
]
for (const [page, headwear, spares] of figurePages) {
  const {
    start,
    events: [event],
  } = pages[page - 1]
  const display = page <= 75 ? 75 : 234
  assert.deepEqual([event.n, event.batch, event.placeOn], [0, true, display])
  const group = bricks.filter((b) => b.tick === start)
  const parts = (id) => group.filter((b) => b.id === id + '.dat')
  const one = (id) => {
    assert.equal(parts(id).length, 1, 'Page ' + page + ' part ' + id)
    return parts(id)[0].matrix
  }
  assert.deepEqual(
    group.filter((b) => b.spare).map((b) => b.id),
    spares.map((id) => id + '.dat'),
  )
  for (const b of group) {
    assert.ok(visible(b, ticks[start]))
    assert.ok(!visible(b, ticks[pages[page].start], true))
    assert.equal(visible(b, ticks[pages[display - 1].start], true), !b.spare)
    assert.equal(visible(b, ticks.at(-1), true), !b.spare)
  }
  assert.deepEqual(origin(one(headwear)), origin(one('3626cp01')))
  const hands = parts(3820)
  assert.equal(hands.length, 2)
  for (const side of [-1, 1]) {
    const arm = one(side < 0 ? 3818 : 3819)
    const shoulder = transform(one(973), [side * 15.552, 9, 0], 1)
    assert.ok(near(origin(arm), shoulder), 'Shoulder on page ' + page)
    // The wrist pin must enter the bore, even when a hand is twisted to hold a tool.
    const wrist = transform(arm, [side * 5, 18.9, -9.9], 1)
    const hand = hands.find((b) => near(origin(b.matrix), wrist))
    assert.ok(hand, 'Detached hand on page ' + page)
    const bore = transform(arm, [0, -Math.SQRT1_2, Math.SQRT1_2], 0)
    assert.ok(near(transform(hand.matrix, [0, 0, 1], 0), bore), 'Reversed hand on page ' + page)
  }
  if (page === 30) ['41879a', 25376, 93559, 98138].forEach(one)
  else [3815, 3816, 3817].forEach(one)
  if (page === 109) one(4449)
  if (page === 126) {
    one(2524)
    for (const id of [90509, 90540]) assert.equal(parts(id).length, 2)
  }
}
assert.equal(bricks.filter((b) => visible(b, ticks.at(-1), true)).length, 1544)

// Similar-looking placements originally substituted parts from a different storey.
const find = (id) => bricks.filter((b) => b.id === id + '.dat')
assert.deepEqual(
  find(3028).map((b) => [b.p, b.matrix[7]]),
  [
    [126, -192],
    [126, -192],
    [181, -368],
  ],
)
assert.deepEqual(
  find(6632).map((b) => b.matrix[2]),
  [1, 1],
)
assert.equal(find(2682).length, 0)
assert.equal(find('2682a').length, 18)

// Every new component should touch something by the end of its page,
// except the deliberately loose puck and the child's alternate hair.
const supported = new Set()
const contacts = read('fit-review').adj
function connections(page, id, target) {
  return contacts.filter(
    ([a, b]) => a[0] === page && a[3] === id + '.dat' && b[3] === target + '.dat',
  ).length
}
assert.equal(connections(30, 93559, 3820), 1)
assert.equal(connections(109, 4449, 3820), 1)
assert.equal(connections(126, 90540, 3820), 2)
assert.equal(connections(104, 87994, '4085a'), 1)
assert.equal(connections(104, 87994, 11090), 1)

for (const [a, b] of contacts) {
  if (a[0] >= b[0]) supported.add(a.join())
  if (b[0] >= a[0]) supported.add(b.join())
}
const loose = []
for (const { page, events } of pages) {
  for (const { n, parts } of events) {
    for (const [i, [id]] of parts.entries()) {
      if (!supported.has([page, n, i, id].join())) loose.push([page, id])
    }
  }
}
assert.deepEqual(loose, [
  [30, '98138.dat'],
  [30, '3277.dat'],
])
console.log(
  'Alpine Lodge: 234 pages, five figures, ten wrist connections and three alternate parts verified.',
)
