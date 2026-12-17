// A tick represents one loose element, one attachment, or one inspection.
export function compile(pages) {
  const ticks = [],
    bricks = [],
    joins = []
  for (const pg of pages) {
    const p = pg.page
    pg.route ??=
      p < 32
        ? Math.min(p < 16 ? 15 : p < 20 ? 19 : p <= 22 ? p : p <= 25 ? 25 : 31, 31)
        : p < 242
          ? 'base'
          : p < 292
            ? 'exp'
            : p < 300
              ? 'a'
              : 'b'
    pg.start = ticks.length
    for (const event of pg.events) {
      event.start = ticks.length
      const { n, parts, join, batch } = event
      if (join) joins.push({ route: pg.route, from: join, until: event.start, end: n, pg: p })
      for (let i = 0; i < Math.max(1, parts.length); i++) {
        if ((!batch || !i) && !event.linked?.includes(i))
          ticks.push({ pg, event, index: ticks.length, pieces: [] })
        if (!parts[i]) continue
        const [id, color, ...matrix] = parts[i]
        const piece = { id, color, matrix, tick: ticks.length - 1, n, p, route: pg.route }
        if (i >= event.spare) piece.spare = true
        if (pg.route !== 'import' && [292, 301].includes(p) && id === '2431.dat')
          piece.plate = i === 2 ? 7 : 8
        bricks.push(piece)
        ticks.at(-1).pieces.push(piece)
      }
      event.end = ticks.length
    }
    pg.end = ticks.length
  }
  const removal = ticks.find((t) => t.event.remove)?.index ?? Infinity
  for (const tick of ticks) {
    const { pg, event, index } = tick
    const active = joins.filter(
      (j) => j.route === pg.route && event.n >= j.from && index < j.until && event.n <= j.end,
    )
    tick.group = active[0]
    tick.join = joins.find((j) => j.until === index)
    if (tick.join)
      tick.moving = bricks.filter(
        (b) => b.route === pg.route && b.n >= tick.join.from && b.tick < index,
      )
    else if (event.remove)
      tick.moving = bricks.filter((b) => b.route === 'base' && b.n === event.remove)
    else if (event.check)
      tick.moving = bricks.filter(
        (b) => b.route === pg.route && !b.spare && b.n >= event.check[0] && b.n <= event.check[1],
      )
    else tick.moving = tick.pieces
  }
  function visible(b, t, whole = false) {
    const { pg, index, group } = t
    if (b.tick > index) return false
    if (b.spare && t.pg.page !== b.p) return false
    if (b.route !== pg.route && !(b.route === 'base' && pg.page >= 242)) return false
    if (b.n === 91 && b.route === 'base' && index > removal) return false
    return whole || !group || (b.route === pg.route && b.n >= group.from)
  }
  return { ticks, bricks, pages, visible, page: (p) => pages[p - pages[0].page] }
}
