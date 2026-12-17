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
        (entry.id === '10317' ? '' : '/sets/' + entry.id) +
          '/thumb/' +
          (entry.cover ?? entry.first) +
          '.webp',
        true,
      )
      const name = document.createElement('strong')
      name.textContent = entry.title
      const detail = document.createElement('small')
      detail.textContent =
        (entry.mode === '3d'
          ? '3D playback'
          : entry.guided
            ? entry.books + ' books · Guided steps'
            : 'Diagrams only') +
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
  stage.setAttribute('aria-label', 'Building instructions')
  const sheet = document.createElement('div')
  sheet.id = 'sheet'
  const panel = document.createElement('div')
  panel.id = 'activePanel'
  panel.hidden = true
  sheet.append(img, panel)
  stage.append(sheet)
  let state = { x: 0, y: 0, scale: 1 },
    follow,
    last,
    drag
  function update() {
    let { x, y, scale } = state
    const active = last?.event.panel
    if (active && (follow ?? stage.clientWidth <= 680)) {
      const [left, top, width, height] = active
      const sw = sheet.offsetWidth,
        sh = sheet.offsetHeight
      if (sw && sh) {
        const space = stage.clientWidth <= 680 && stage.clientHeight > 340 ? 10 : 120
        scale *= Math.max(
          1,
          Math.min(
            (stage.clientWidth - space) / (sw * width),
            (stage.clientHeight - 14) / (sh * height),
          ),
        )
        x += (0.5 - left - width / 2) * sw * scale
        y += (0.5 - top - height / 2) * sh * scale
      }
    }
    sheet.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
  }
  new ResizeObserver(update).observe(sheet)
  function zoom(k) {
    state.scale = Math.max(0.4, Math.min(7, state.scale / k))
    update()
    changed()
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
    changed()
  }
  stage.onlostpointercapture = () => {
    drag = null
  }
  function restore(s) {
    state = s || { x: 0, y: 0, scale: 1 }
    update()
    changed()
  }
  return {
    draw(t) {
      if (last === t) return
      if (last?.pg !== t.pg) {
        img.src = asset('/pages/' + t.pg.page + '.webp')
        img.alt = 'Manual page ' + t.pg.page
      }
      last = t
      panel.hidden = !t.event.panel
      if (t.event.panel) {
        const [x, y, w, h] = t.event.panel
        Object.assign(panel.style, {
          left: x * 100 + '%',
          top: y * 100 + '%',
          width: w * 100 + '%',
          height: h * 100 + '%',
        })
      }
      update()
    },
    zoom,
    restore,
    reset() {
      follow = false
      restore(null)
    },
    state: () => (state.scale === 1 && !state.x && !state.y ? null : { ...state }),
    highlight() {},
    whole() {},
    focus() {
      follow = true
      restore(null)
    },
  }
}
