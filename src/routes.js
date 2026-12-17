// A standalone HTML file can't serve nested paths. Keep its route in the fragment.
export function setURL(base, id, { page, finished, highlights } = {}) {
  const url = new URL(base)
  let path = '/set/' + encodeURIComponent(id)
  if (finished) path += '/finished'
  else if (page) path += '/page/' + page
  if (highlights) path += '/highlights'
  for (const key of ['set', 'page', 'view', 'highlights']) url.searchParams.delete(key)
  if (url.protocol === 'file:') url.hash = path
  else url.pathname = path
  return url
}

export function readRoute(url) {
  const path = url.protocol === 'file:' ? url.hash.slice(1) : url.pathname
  const match = /^\/set\/([\w-]+)(?:\/page\/(\d+)|\/(finished))?(\/highlights)?\/?$/.exec(path)
  if (match) {
    return { id: match[1], page: Number(match[2]), finished: !!match[3], highlights: !!match[4] }
  }

  // Accept links saved before path-based routing.
  const params = url.searchParams
  return {
    id: params.get('set'),
    page: Number(params.get('page')),
    finished: params.get('view') === 'finished',
    highlights: params.get('highlights') === '1',
  }
}
