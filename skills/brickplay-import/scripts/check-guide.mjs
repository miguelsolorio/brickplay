// Validate a staged or installed guided set with the actual Brickplay timeline.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { compile } = await import(pathToFileURL(resolve('src/timeline.js')))
const read = (name) => JSON.parse(readFileSync(resolve(process.argv[2], name), 'utf8'))
const rows = read('build.json')
const { items, colors } = read('parts.json')
const lastStep = new Map()
let bag = 0
for (const [index, row] of rows.entries()) {
  const where = 'Page ' + row.page
  assert.equal(row.page, index + 1)
  assert.ok(row.section?.trim() && row.title?.trim() && row.events.length, where)
  if (row.bag !== null) {
    assert.ok(Number.isInteger(row.bag) && row.bag > 0, where + ' invalid bag')
    if (row.bag !== bag) assert.equal(row.bag, ++bag, where + ' check the bag boundary')
  }
  assert.equal(row.route, 'import')
  assert.equal(
    row.pieces,
    row.events.reduce((n, e) => n + e.parts.length, 0),
  )
  assert.deepEqual(row.steps, row.events.map((e) => e.n).filter(Boolean))
  for (const e of row.events) {
    assert.ok(Number.isInteger(e.n) && e.n >= 0, where)
    if (e.n && e.action !== 'Detail') {
      const prev = lastStep.get(row.section) || 0
      assert.equal(e.n, prev + 1, where + ' check printed steps in ' + row.section)
      lastStep.set(row.section, e.n)
    }
    if (e.join || e.placeFrom) assert.equal(e.parts.length, 0, where)
    if (e.placeOn)
      assert.ok(
        Number.isInteger(e.placeOn) && e.placeOn > row.page && e.placeOn <= rows.length,
        where,
      )
    if (e.spare !== undefined)
      assert.ok(Number.isInteger(e.spare) && e.spare > 0 && e.spare < e.parts.length, where)
    if (e.linked)
      assert.ok(
        e.linked.every((i) => Number.isInteger(i) && i > 0 && i < e.parts.length),
        where,
      )
  }
}
const { ticks, bricks, visible } = compile(rows)
assert.ok(bricks.length && rows[0].pieces)
for (const b of bricks) {
  assert.ok(items[b.id] && colors[b.color], b.id + ' colour ' + b.color)
  assert.ok(b.matrix.length === 12 && b.matrix.every(Number.isFinite))
  assert.ok(visible(b, ticks[b.tick]), 'Hidden placement on page ' + b.p)
  assert.equal(
    visible(b, ticks.at(-1), true),
    !b.spare || b.p === rows.at(-1).page,
    'Unexpected final visibility for ' + b.id + ' from page ' + b.p,
  )
}
for (const t of ticks) {
  const where = 'Page ' + t.pg.page + ', step ' + t.event.n
  assert.ok(t.moving.length || t.event.action, where + ' has no move or instruction')
  if (t.join) {
    const start = ticks[t.join.start]
    assert.ok(start && start.pg.section === t.pg.section && start.event.action !== 'Detail', where)
    assert.ok(t.moving.length, where)
    assert.deepEqual(
      t.moving,
      ticks.slice(start.index, t.index).flatMap((frame) => frame.pieces),
      where,
    )
  }
  if (t.event.placeFrom) {
    for (const p of [t.event.placeFrom].flat())
      assert.ok(
        t.moving.some((b) => b.p === p),
        where,
      )
  }
  for (const b of t.moving) assert.ok(visible(b, t), where + ' hides ' + b.id)
}
console.log(
  rows.length,
  'pages,',
  bag,
  'bags,',
  bricks.length,
  'components,',
  ticks.length,
  'moves',
)
