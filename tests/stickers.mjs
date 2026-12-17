import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from '../src/timeline.js'

for (const [id, count] of Object.entries({ 10317: 10, 42171: 74, 75192: 12, 75419: 50, 77984: 28 })) {
  const root = id === '10317' ? 'public/' : 'public/sets/' + id + '/'
  const read = (name) => JSON.parse(readFileSync(root + name))
  const { bricks } = compile(read('build.json'))
  const { stickers, items } = read('parts.json')
  const png = readFileSync(root + 'stickers.png')
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20)
  const numbers = new Set()
  if (id === '77984') {
    // Both doors use the original vector emblem instead of a raster crop.
    assert.equal(bricks.filter((b) => b.id.startsWith('jpcrest')).length, 2)
    numbers.add(23)
  }
  for (const [index, entry] of Object.entries(stickers)) {
    const b = bricks[index]
    assert.equal(entry.id, b.id, id + ' placement ' + index)
    assert.ok(items[entry.id] && entry.prints.length)
    if (entry.alternate) assert.equal(b.edition, '29')
    for (const d of [...entry.prints, ...(entry.alternate ?? [])]) {
      if (typeof d.sticker === 'number') numbers.add(d.sticker)
      const [x, y, w, h] = d.rect
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height)
      assert.ok(d.depth > 0 && d.size.every((v) => v > 0))
      assert.ok(d.center.every(Number.isFinite))
      for (const axis of [d.right, d.down]) assert.ok(Math.abs(Math.hypot(...axis) - 1) < 0.001)
      assert.ok(Math.abs(d.right.reduce((dot, v, i) => dot + v * d.down[i], 0)) < 0.001)
    }
  }
  assert.deepEqual(numbers, new Set(Array.from({ length: count }, (_, i) => i + 1)))
  if (id === '42171') {
    const panels = bricks.flatMap((b, i) =>
      b.id === 'w14-intake.dat' ? [stickers[i].prints[0]] : [],
    )
    assert.equal(panels.length, 2)
    assert.ok(panels.every((d) => d.sticker === 8 && d.rect[2] >= 1000))
  }
  if (id === '77984') {
    const variants = Object.values(stickers).filter((e) => e.alternate)
    assert.deepEqual(
      variants.map((e) => e.alternate[0].sticker),
      [9, 18, 6, 6, 14, 14],
    )
  }
  console.log(id, count, 'sticker designs verified')
}
