import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { build } from 'vite'
import { setURL, sitePath } from '../src/routes.js'

// Only publish reviewed 3D models. Local imports and instruction scans stay private.
const ids = ['10317', '77984', '75419', '42171', '75192', '10293', '10308', '10280', '10281', '21321', '75277', '10252', '21042']
const library = JSON.parse(readFileSync('public/library.json', 'utf8'))
const books = ids.map((id) => {
  const book = library.find((entry) => entry.id === id)
  if (book?.mode !== '3d' || book.cover !== 'finished') throw new Error('Check model ' + id)
  return { ...book, externalManual: true }
})
const base = 'https://miguelsolorio.com' + sitePath
const outDir = 'dist/site'
const measurementId = 'G-PDB3DT24E5'
await build({
  base,
  define: { 'import.meta.env.BRICKPLAY_SITE': 'true' },
  build: { outDir, emptyOutDir: true, copyPublicDir: false },
  plugins: [
    {
      name: 'google-analytics',
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: {
              async: true,
              src: `https://www.googletagmanager.com/gtag/js?id=${measurementId}`,
            },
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
  'CAlicense.txt',
  'CAlicense4.txt',
  'CAreadme.txt',
  'brickplay-social.jpg',
  'icon-32.png',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'mark.svg',
  'site.webmanifest',
])
  publish(file)
for (const id of ids) {
  const root = id === '10317' ? '' : 'sets/' + id + '/'
  for (const file of [
    'build.json',
    'parts.json',
    'mesh.pack',
    'credits.txt',
    'thumb/finished.webp',
  ])
    publish(root + file)
  if (JSON.parse(readFileSync('public/' + root + 'parts.json')).stickers)
    publish(root + 'stickers.png')
}
writeFileSync(outDir + '/library.json', JSON.stringify(books))

// Link previews are fetched before the player runs. Give each set the same
// application shell and hashed assets, but its own crawlable head.
const shell = readFileSync(outDir + '/index.html', 'utf8')
const escape = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
for (const book of books) {
  const url = setURL(base, book.id)
  const file = 'social/' + book.id + '.jpg'
  publish(file)
  const image = new URL(file, base).href
  const name = escape(book.title)
  const title = name + ' (' + book.id + ') · Brickplay'
  const description =
    'Build the ' +
    name +
    ' in 3D. Rotate the model, replay each step and inspect how the pieces fit together.'
  const alt = 'The finished ' + name + ' model, set ' + book.id + ', in Brickplay.'
  const head = `<title>${title}</title>
    <link rel="canonical" href="${url.href}" />
    <meta name="description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Brickplay" />
    <meta property="og:url" content="${url.href}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${alt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
    <meta name="twitter:image:alt" content="${alt}" />`
  const document = shell
    .replace(/\s*<meta (?:property="og:[^"]+"|name="twitter:[^"]+"|name="description") [^>]*>/g, '')
    .replace('<title>Brickplay</title>', () => head)
  if (!document.includes(head)) throw new Error('Missing social metadata for ' + book.id)
  const dir = outDir + '/' + url.href.slice(base.length)
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + 'index.html', document)
}
