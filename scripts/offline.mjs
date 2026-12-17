import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
const read = (file) => readFileSync('dist' + file)
const b64 = (file) => read(file).toString('base64')
const inline = (file, type) => 'data:' + type + ';base64,' + b64(file)
let html = read('/index.html').toString()
const blocks = []
function add(file, type) {
  blocks.push(
    '<script type="application/octet-stream" id="asset:' +
      file +
      '" data-type="' +
      type +
      '">' +
      b64(file) +
      '</script>',
  )
}
add('/library.json', 'application/json')
for (const entry of JSON.parse(read('/library.json'))) {
  if (entry.id === '10317') continue
  const path = '/sets/' + entry.id + '/'
  add(path + 'build.json', 'application/json')
  if (entry.mode === '3d') {
    add(path + 'parts.json', 'application/json')
    add(path + 'mesh.pack', 'application/octet-stream')
    if (entry.editions || entry.guided) add(path + 'credits.txt', 'text/plain;charset=utf-8')
  }
  for (const dir of ['pages', 'thumb'])
    for (const file of readdirSync('dist' + path + dir))
      if (file.endsWith('.webp')) add(path + dir + '/' + file, 'image/webp')
}
add('/build.json', 'application/json')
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
  .replaceAll('/icon-32.png', inline('/icon-32.png', 'image/png'))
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
html = html.replace('</body>', () => blocks.join('\n') + '\n</body>')
mkdirSync('output', { recursive: true })
writeFileSync('output/Brickplay.html', html)
console.log('Offline player', Math.round(html.length / 1048576), 'MB')
