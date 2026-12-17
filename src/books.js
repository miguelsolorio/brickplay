import { asset } from './assets'

export function libraryButton(books, book, open) {
  const button = document.getElementById('library')
  button.onclick = () => {
    open('Build library', 'small', '<div id="books"></div>')
    for (const entry of books) {
      const link = document.createElement('a')
      const url = new URL(location.href)
      url.search = ''
      if (entry.id !== '10317') url.searchParams.set('set', entry.id)
      link.href = url.href
      link.classList.toggle('current', entry.id === book.id)
      const img = new Image()
      img.src = asset(
        (entry.id === '10317' ? '' : '/sets/' + entry.id) + '/thumb/' + entry.first + '.webp',
        true,
      )
      const name = document.createElement('strong')
      name.textContent = entry.title
      const detail = document.createElement('small')
      detail.textContent =
        (entry.mode === '3d' ? '3D playback' : 'Diagrams only') +
        ' · ' +
        (entry.last - entry.first + 1) +
        ' pages'
      name.append(detail)
      link.append(img, name)
      document.getElementById('books').append(link)
    }
  }
}

export function reader(stage, changed) {
  const img = new Image()
  img.draggable = false
  img.id = 'paper'
  stage.append(img)
  let state = { x: 0, y: 0, scale: 1 },
    last,
    drag
  function update() {
    img.style.transform =
      'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.scale + ')'
    changed()
  }
  function zoom(k) {
    state.scale = Math.max(0.4, Math.min(7, state.scale / k))
    update()
  }
  stage.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(e.deltaY * 0.001))
  }
  stage.onpointerdown = (e) => {
    stage.setPointerCapture(e.pointerId)
    drag = [e.clientX - state.x, e.clientY - state.y]
  }
  stage.onpointermove = (e) => {
    if (!drag) return
    state.x = e.clientX - drag[0]
    state.y = e.clientY - drag[1]
    update()
  }
  stage.onlostpointercapture = () => {
    drag = null
  }
  function restore(s) {
    state = s || { x: 0, y: 0, scale: 1 }
    update()
  }
  return {
    draw(t) {
      if (last === t.pg.page) return
      last = t.pg.page
      img.src = asset('/pages/' + last + '.webp')
      img.alt = 'Manual page ' + last
    },
    zoom,
    restore,
    reset: () => restore(null),
    state: () => (state.scale === 1 && !state.x && !state.y ? null : { ...state }),
    highlight() {},
    whole() {},
    focus() {},
  }
}
