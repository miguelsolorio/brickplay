import {
  readFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  openSync,
  closeSync,
  writeFileSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
const read = (file) => readFileSync('dist' + file)
const b64 = (file) => read(file).toString('base64')
const inline = (file, type) => 'data:' + type + ';base64,' + b64(file)
let html = read('/index.html').toString()
const assets = []
function add(file, type) {
  assets.push({ file, type })
}
add('/library.json', 'application/json')
for (const entry of JSON.parse(read('/library.json'))) {
  if (entry.id === '10317') continue
  const path = '/sets/' + entry.id + '/'
  add(path + 'build.json', 'application/json')
  if (entry.mode === '3d') {
    if (JSON.parse(read(path + 'parts.json')).stickers) add(path + 'stickers.png', 'image/png')
    add(path + 'parts.json', 'application/json')
    add(path + 'mesh.pack', 'application/octet-stream')
    if (entry.editions || entry.guided) add(path + 'credits.txt', 'text/plain;charset=utf-8')
  }
  for (const dir of ['pages', 'thumb']) {
    if (!existsSync('dist' + path + dir) && entry.mode === '3d') continue
    for (const file of readdirSync('dist' + path + dir))
      if (file.endsWith('.webp')) add(path + dir + '/' + file, 'image/webp')
  }
}
add('/build.json', 'application/json')
add('/stickers.png', 'image/png')
add('/parts.json', 'application/json')
add('/mesh.pack', 'application/octet-stream')
add('/credits.txt', 'text/plain;charset=utf-8')
for (const folder of ['pages', 'thumb']) {
  for (const file of readdirSync('dist/' + folder))
    if (file.endsWith('.webp')) add('/' + folder + '/' + file, 'image/webp')
}
// The standalone file has no public URL for installation or link previews.
html = html
  .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '')
  .replace(/<meta (?:property="og:|name="twitter:)[^>]*>/g, '')
  .replace(/\/icon-32\.png(?:\?v=\d+)?/, inline('/icon-32.png', 'image/png'))
  .replaceAll('/mark.svg', inline('/mark.svg', 'image/svg+xml'))
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/, (_, css) => {
  const styles = read(css)
    .toString()
    .replace(/url\((\/assets\/[^)]+)\)/g, (_, file) => 'url(' + inline(file, 'font/woff2') + ')')
  return '<style>' + styles + '</style>'
})
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/, (_, js) => {
  const code = read(js)
    .toString()
    .replace(/<\/script/gi, '<\\/script')
  return '<script type="module">' + code + '</script>'
})
// A library can exceed V8's maximum string length. Encode one asset at a time
// and replace the previous player only after the complete file is on disk.
const end = html.lastIndexOf('</body>')
if (end < 0) throw new Error('Missing closing body tag')
mkdirSync('output', { recursive: true })
const target = 'output/Brickplay.html'
const temp = target + '.' + process.pid + '.tmp'
const fd = openSync(temp, 'wx')
try {
  try {
    writeFileSync(fd, html.slice(0, end))
    for (const { file, type } of assets) {
      writeFileSync(
        fd,
        `<script type="application/octet-stream" id="asset:${file}" data-type="${type}">`,
      )
      writeFileSync(fd, b64(file))
      writeFileSync(fd, '</script>\n')
    }
    writeFileSync(fd, html.slice(end))
  } finally {
    closeSync(fd)
  }
  renameSync(temp, target)
} finally {
  rmSync(temp, { force: true })
}
console.log('Offline player', Math.round(statSync(target).size / 1048576), 'MB')
