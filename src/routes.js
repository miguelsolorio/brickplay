// The portfolio publishes one static HTML document per set. Page and view
// shortcuts use the same document so crawlers always see that set's metadata.
export const sitePath = '/projects/brickplay/'

export function usesHash(url) {
  return url.protocol === 'file:' || !/^\/(?:set\/|index\.html$|$)/.test(url.pathname)
}

export function setURL(base, id, { page, finished, highlights } = {}) {
  const url = new URL(base)
  for (const key of ['set', 'page', 'view', 'highlights']) url.searchParams.delete(key)
  const set = 'set/' + encodeURIComponent(id)
  if (url.protocol !== 'file:' && url.pathname.startsWith(sitePath)) {
    url.pathname = sitePath + set + '/'
    url.hash = ''
    if (finished) url.searchParams.set('view', 'finished')
    else if (page) url.searchParams.set('page', page)
    if (highlights) url.searchParams.set('highlights', '1')
    return url
  }

  let path = '/' + set
  if (finished) path += '/finished'
  else if (page) path += '/page/' + page
  if (highlights) path += '/highlights'
  if (usesHash(url)) url.hash = path
  else url.pathname = path
  return url
}

export function readRoute(url) {
  // Older portfolio links and the standalone player use #/set/... paths.
  const path = usesHash(url) ? url.hash.slice(1) : url.pathname
  const match = /^\/set\/([\w-]+)(?:\/page\/(\d+)|\/(finished))?(\/highlights)?\/?$/.exec(path)
  if (match) {
    return { id: match[1], page: Number(match[2]), finished: !!match[3], highlights: !!match[4] }
  }

  const hosted = url.pathname.startsWith(sitePath)
    ? /^set\/([\w-]+)(?:\/(?:index\.html)?)?$/.exec(url.pathname.slice(sitePath.length))
    : null
  const params = url.searchParams
  return {
    id: hosted?.[1] ?? params.get('set'),
    page: Number(params.get('page')),
    finished: params.get('view') === 'finished',
    highlights: params.get('highlights') === '1',
  }
}
