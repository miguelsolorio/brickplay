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
  if (!embedded) return path
  const bytes = Uint8Array.from(atob(embedded.textContent), (ch) => ch.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: embedded.dataset.type }))
  urls.set(path, url)
  return url
}
