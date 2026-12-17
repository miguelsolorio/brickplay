import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { compile } from '../src/timeline.js'
const json = (p) => JSON.parse(readFileSync(p, 'utf8'))
const library = json('public/library.json')
for (const id of ['10317', '77984', '75419']) {
  const book = library.find((entry) => entry.id === id)
  assert.equal(book.cover, 'finished')
  const root = id === '10317' ? 'public' : 'public/sets/' + id
  assert(existsSync(root + '/thumb/' + book.cover + '.webp'), book.title)
}
const d = compile(json('public/build.json'))
const parts = json('public/parts.json')
assert.equal(d.pages.length, 295)
assert.equal(d.pages.flatMap((p) => p.steps).length, 631)
for (let i = 12; i <= 306; i++) {
  const page = d.page(i)
  assert.equal(page.page, i)
  assert(page.start < page.end)
  assert(existsSync('public/pages/' + i + '.webp') && existsSync('public/thumb/' + i + '.webp'))
  assert(page.steps.every((n) => page.events.some((event) => event.n === n)))
}
const at = (p) => d.ticks[d.page(p).end - 1]
for (const b of d.bricks) {
  assert(parts.items[b.id], b.id)
  assert(b.matrix.length === 12 && b.matrix.every(Number.isFinite))
}
for (const tick of d.ticks) {
  const desc = 'p' + tick.pg.page + ' step ' + tick.event.n
  assert(tick.moving.length, desc)
  assert(
    tick.moving.every((b) => d.visible(b, tick)),
    desc,
  )
}
for (const page of [291, 299, 306]) {
  const parts = d.bricks.filter((b) => d.visible(b, at(page)))
  const unique = new Set(parts.map((b) => [b.id, ...b.matrix].join()))
  assert.equal(unique.size, parts.length)
  assert(!parts.some((b) => b.route === 'base' && b.n === 91))
  assert.equal(
    parts.some((b) => b.route === 'exp'),
    page === 291,
  )
  assert.equal(
    parts.some((b) => b.route === 'a'),
    page === 299,
  )
  assert.equal(
    parts.some((b) => b.route === 'b'),
    page === 306,
  )
  console.log('Page', page, parts.length, 'mesh instances')
}
console.log('Verified', d.pages.length, 'pages,', d.ticks.length, 'moves')

// The diagram shows some multi-mesh elements as a single physical move.
assert.deepEqual(
  d.ticks.slice(0, 2).map((t) => t.pieces[0].id),
  ['3665a.dat', '4477.dat'],
)
for (const p of [61, 124, 129, 142, 155, 197]) {
  const moves = d.ticks.slice(d.page(p).start, d.page(p).end)
  assert(moves.some((t) => t.pieces.length === 2 && t.pieces.some((b) => b.id === '2429.dat')))
}
assert(d.ticks.some((t) => t.pg.page === 86 && t.pieces.length === 3))
assert.equal(d.page(206).pieces, 11)
assert.equal(d.page(231).pieces, 2)
for (const p of [231, 292, 301]) {
  const spare = d.bricks.find((b) => b.p === p && b.spare)
  assert(spare && d.visible(spare, at(p)))
  assert(!d.visible(spare, at(p + 1)))
}
for (const p of [221, 222])
  assert.equal(d.bricks.find((b) => b.p === p && b.id === '66906.dat').color, 4)
assert.deepEqual(
  d
    .page(257)
    .events[0].parts.slice(3, 7)
    .map((p) => p[0]),
  ['32034.dat', '32034.dat', '32062.dat', '32062.dat'],
)
assert.deepEqual(
  d.page(298).events[2].parts.map((p) => p.at(-1)),
  [-300, -180, -300, -180],
)
