export const placementTime = 0.82

// A tick represents one loose element, one attachment, or one inspection.
export function compile(pages, edition = null) {
  const state = { edition }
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
      if (join) {
        // The sign and alternate finishes reuse printed step numbers.
        // Use the latest matching event to delimit each imported assembly.
        const start =
          pg.route === 'import'
            ? ticks.findLast((t) => t.event.n === join && t.pg.edition === pg.edition)?.event.start
            : undefined
        joins.push({
          route: pg.route,
          from: join,
          start,
          until: event.start,
          end: n,
          pg: p,
        })
      }
      for (let i = 0; i < Math.max(1, parts.length); i++) {
        if ((!batch || !i) && !event.linked?.includes(i))
          ticks.push({ pg, event, index: ticks.length, pieces: [] })
        if (!parts[i]) continue
        const [id, color, ...matrix] = parts[i]
        const piece = {
          id,
          color,
          matrix,
          tick: ticks.length - 1,
          n,
          p,
          route: pg.route,
        }
        if (pg.edition) piece.edition = pg.edition
        if (event.placeOn) piece.placeOn = event.placeOn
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
  for (const tick of ticks) {
    const { pg, event, index } = tick
    const active = joins.filter(
      (j) =>
        j.route === pg.route &&
        (j.start == null ? event.n >= j.from : index >= j.start) &&
        index < j.until &&
        (j.start != null || event.n <= j.end),
    )
    tick.group = active[0]
    tick.join = joins.find((j) => j.until === index)
    if (event.placeFrom) {
      const sources = [event.placeFrom].flat()
      tick.moving = bricks.filter((b) => sources.includes(b.p) && b.placeOn === pg.page)
    } else if (tick.join)
      tick.moving = bricks.filter(
        (b) =>
          b.route === pg.route &&
          (tick.join.start == null ? b.n >= tick.join.from : b.tick >= tick.join.start) &&
          b.tick < index,
      )
    else if (event.remove) {
      tick.moving = bricks.filter(
        (b) =>
          b.route === pg.route &&
          b.tick < index &&
          b.n >= event.remove &&
          b.n <= (event.through ?? event.remove),
      )
      for (const b of tick.moving) b.removed = { index, edition: pg.edition }
    } else if (event.check)
      tick.moving = bricks.filter(
        (b) => b.route === pg.route && !b.spare && b.n >= event.check[0] && b.n <= event.check[1],
      )
    else tick.moving = tick.pieces
  }
  function visible(b, t, whole = false) {
    const { pg, index, group } = t
    if (b.tick > index) return false
    const selected = pg.edition || (state.edition === '18' ? '29' : state.edition)
    if (b.edition && b.edition !== selected) return false
    if (
      b.removed &&
      index > b.removed.index &&
      (!b.removed.edition || b.removed.edition === selected)
    )
      return false
    // A loose assembly (such as display figures) can wait off the work area.
    if (b.placeOn && pg.page > b.p && pg.page < b.placeOn) return false
    if (!whole && pg.detailFrom && b.p < pg.detailFrom && b.placeOn !== pg.page) return false
    if (b.spare && t.pg.page !== b.p) return false
    if (b.route !== pg.route && !(b.route === 'base' && pg.page >= 242)) return false
    return (
      whole ||
      !group ||
      (b.route === pg.route && (group.start == null ? b.n >= group.from : b.tick >= group.start))
    )
  }
  return {
    ticks,
    bricks,
    pages,
    visible,
    state,
    page: (p) => pages[p - pages[0].page],
  }
}
