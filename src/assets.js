// The offline build stores the same files in non-executable HTML data blocks.
const urls = new Map()
let prefix = ''
export function selectBook(id) {
  prefix = id === '10317' ? '' : '/sets/' + id
}
export function asset(path, global = false) {
  if (!global) path = prefix + path
  if (urls.has(path)) return urls.get(path)
  const embedded = document.getElementById('asset:' + path)
  if (!embedded) return import.meta.env.BASE_URL + path.slice(1)
  const bytes = Uint8Array.from(atob(embedded.textContent), (ch) => ch.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: embedded.dataset.type }))
  urls.set(path, url)
  return url
}

export async function fetchAsset(path) {
  const response = await fetch(asset(path)).catch((cause) => {
    throw new Error('Unable to fetch ' + prefix + path, { cause })
  })
  if (!response.ok) throw new Error(prefix + path + ' returned HTTP ' + response.status)
  // A missing file can be served as the application shell with a 200 status.
  if (/^text\/html\b/i.test(response.headers.get('content-type'))) {
    throw new Error('The server returned HTML for ' + prefix + path)
  }
  return response
}

export async function loadJSON(path) {
  const response = await fetchAsset(path)
  return response.json().catch((cause) => {
    throw new Error('Invalid JSON in ' + prefix + path, { cause })
  })
}
