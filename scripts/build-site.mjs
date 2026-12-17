import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { build } from 'vite'

// Only publish reviewed 3D models. Local imports and instruction scans stay private.
const ids = ['10317', '77984', '75419', '42171']
const library = JSON.parse(readFileSync('public/library.json', 'utf8'))
const books = ids.map((id) => {
  const book = library.find((entry) => entry.id === id)
  if (book?.mode !== '3d' || book.cover !== 'finished') throw new Error('Check model ' + id)
  return { ...book, externalManual: true }
})
const outDir = 'dist/site'
const measurementId = 'G-PDB3DT24E5'
await build({
  base: 'https://miguelsolorio.com/projects/brickplay/',
  build: { outDir, emptyOutDir: true, copyPublicDir: false },
  plugins: [
    {
      name: 'google-analytics',
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: { async: true, src: `https://www.googletagmanager.com/gtag/js?id=${measurementId}` },
            injectTo: 'head',
          },
          {
            tag: 'script',
            children: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${measurementId}');`,
            injectTo: 'head',
          },
        ]
      },
    },
  ],
})

function publish(file) {
  const dest = outDir + '/' + file
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync('public/' + file, dest)
}
for (const file of [
  'CAlicense.txt', 'CAlicense4.txt', 'CAreadme.txt', 'brickplay-social.jpg',
  'icon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'mark.svg', 'site.webmanifest',
]) publish(file)
for (const id of ids) {
  const root = id === '10317' ? '' : 'sets/' + id + '/'
  for (const file of ['build.json', 'parts.json', 'mesh.pack', 'stickers.png', 'credits.txt', 'thumb/finished.webp'])
    publish(root + file)
}
writeFileSync(outDir + '/library.json', JSON.stringify(books))
