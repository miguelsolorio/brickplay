import { existsSync, readFileSync } from 'node:fs'

// A checkout can include a playable model without the locally downloaded booklet.
export default function config() {
  const books = JSON.parse(readFileSync('public/library.json', 'utf8'))
  const external = books
    .filter(
      ({ id, first, mode }) =>
        id !== '10317' && mode === '3d' && !existsSync(`public/sets/${id}/pages/${first}.webp`),
    )
    .map(({ id }) => id)
  return {
    define: { 'import.meta.env.EXTERNAL_MANUALS': JSON.stringify(external) },
    // Generated offline HTML in output/ and tmp/ can exceed Node's string limit.
    optimizeDeps: { entries: ['index.html'] },
  }
}
