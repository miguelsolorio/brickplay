import { asset } from './assets'
import { setURL } from './routes'

function cover(entry) {
  const root = entry.id === '10317' ? '' : '/sets/' + entry.id
  return asset(root + '/thumb/' + (entry.cover ?? entry.first) + '.webp', true)
}

export function libraryButton(books, book, onOpen) {
  const button = document.getElementById('library')
  button.querySelector('img').src = cover(book)
  button.querySelector('.badge').textContent = book.id
  button.setAttribute('aria-label', book.title + ' ' + book.id + ' · Build library')
  const title = document.getElementById('buildTitle')
  title.textContent = book.title
  if (book.shortTitle && book.title.endsWith(book.shortTitle)) {
    const prefix = document.createElement('span')
    prefix.textContent = book.title.slice(0, -book.shortTitle.length)
    title.replaceChildren(prefix, book.shortTitle)
  }
  const picker = document.getElementById('buildPicker')
  const list = document.getElementById('books')
  const search = document.querySelector('#buildSearch input')
  const empty = document.getElementById('noBuilds')
  const searchable = books.length > 10
  document.getElementById('buildSearch').hidden = !searchable
  search.autofocus = searchable

  function buildLink(entry) {
    const link = document.createElement('a')
    link.href = setURL(location.href, entry.id).href
    if (entry.id === book.id) {
      link.className = 'current'
      link.setAttribute('aria-current', 'page')
      link.onclick = () => picker.hidePopover()
    }
    const img = new Image()
    img.alt = ''
    img.loading = 'lazy'
    img.src = cover(entry)
    const name = document.createElement('strong')
    name.textContent = entry.title
    const detail = document.createElement('small')
    detail.textContent =
      entry.id +
      ' · ' +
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
    return link
  }

  let links
  function filter() {
    links ??= books.map(buildLink)
    const query = search.value.trim().toLowerCase()
    const matches = links.filter((_, i) =>
      (books[i].title + ' ' + books[i].id).toLowerCase().includes(query),
    )
    list.replaceChildren(...matches)
    list.scrollTop = 0
    empty.hidden = matches.length > 0
  }

  function revealCurrent() {
    if (!picker.matches(':popover-open') || search.value.trim()) return
    const current = list.querySelector('.current')
    if (!current) return
    list.scrollTop =
      current.offsetTop - list.offsetTop - (list.clientHeight - current.offsetHeight) / 2
  }

  function position() {
    const rect = button.getBoundingClientRect()
    picker.style.setProperty('--left', rect.left + 'px')
    picker.style.setProperty('--top', rect.bottom + 6 + 'px')
  }
  picker.onbeforetoggle = (event) => {
    const opening = event.newState === 'open'
    button.setAttribute('aria-expanded', String(opening))
    if (!opening) return
    onOpen()
    position()
    search.value = ''
    filter()
    requestAnimationFrame(revealCurrent)
  }
  window.addEventListener('resize', () => {
    if (picker.matches(':popover-open')) position()
  })
  document.addEventListener('focusin', ({ target }) => {
    if (picker.matches(':popover-open') && !picker.contains(target) && target !== button)
      picker.hidePopover()
  })
  search.oninput = filter
  function navigate(event) {
    if (event.isComposing || !picker.matches(':popover-open')) return
    const { key, target } = event
    if (key === 'Escape') {
      event.preventDefault()
      picker.hidePopover()
      button.focus()
      return
    }
    if (key === 'Enter' && target === search) {
      event.preventDefault()
      list.firstElementChild?.click()
      return
    }
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return
    event.preventDefault()
    const link = target.closest('a')
    if (key === 'ArrowDown') (link?.nextElementSibling || list.firstElementChild)?.focus()
    else if (link === list.firstElementChild && searchable) search.focus()
    else (link?.previousElementSibling || list.lastElementChild)?.focus()
  }
  button.onkeydown = picker.onkeydown = navigate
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
