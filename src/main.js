import { initTooltips } from './tooltips'
import { feedbackButton } from './feedback'
import { highlightStyles } from './highlights'
import { libraryButton, reader } from './books'
import { readRoute, setURL, usesHash } from './routes'
import { asset, loadJSON, selectBook } from './assets'
import './style.css'
import {
  createElement,
  BookOpen,
  CircleHelp,
  Maximize,
  Minimize,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Plus,
  Minus,
  Scan,
  Rotate3d,
  Highlighter,
  Hand,
  Mouse,
  X,
  Expand,
  SkipBack,
  SkipForward,
  Play,
  Square,
  Search,
  Pause,
  RotateCcw,
  Settings2,
  Check,
  Box,
  ArrowLeft,
  PackageOpen,
  ToyBrick,
  File,
  Flag,
  Copy,
  Volume2,
  VolumeX,
} from 'lucide'
import { compile, placementTime } from './timeline'
import { enableAudio, playSnap } from './brick-sound'
import { viewer, thumbnailer } from './viewer'

const feedbackEnabled =
  import.meta.env.BRICKPLAY_SITE &&
  import.meta.env.VITE_SIGNAL_FEEDBACK !== 'off' &&
  location.origin === 'https://brickplay.miguelsolorio.com'

const icons = {
  BookOpen,
  CircleHelp,
  Maximize,
  Minimize,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Plus,
  Minus,
  Scan,
  Rotate3d,
  Highlighter,
  Hand,
  Mouse,
  X,
  Expand,
  SkipBack,
  SkipForward,
  Play,
  Square,
  Search,
  Pause,
  RotateCcw,
  Settings2,
  Check,
  Box,
  ArrowLeft,
  PackageOpen,
  ToyBrick,
  File,
  Flag,
  Copy,
  Volume2,
  VolumeX,
}
const icon = (k) =>
  createElement(icons[k], { class: 'lucide-' + k.toLowerCase(), 'aria-hidden': 'true' }).outerHTML
const $ = (id) => document.getElementById(id)
const escapeText = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const clamp = (n, a, b) => Math.max(a, Math.min(b, n))
const visible = (id, val) => ($(id).hidden = !val)
const click = (id, fn) => ($(id).onclick = fn)
const label = (id, s) => $(id).setAttribute('aria-label', s)
document.querySelectorAll('[data-i]').forEach((i) => (i.outerHTML = icon(i.dataset.i)))
initTooltips()
function showLoadError(error, retry = () => location.reload()) {
  const title = document.createElement('strong')
  title.textContent = 'Unable to load Brickplay'
  const detail = document.createElement('span')
  detail.textContent = error.message
  const button = document.createElement('button')
  button.className = 'primary'
  button.textContent = 'Retry'
  button.onclick = retry
  $('loading').replaceChildren(title, detail, button)
  visible('loading', true)
}

async function loadLibrary() {
  const preparing = [...$('loading').childNodes]
  for (;;) {
    try {
      const catalog = await loadJSON('/library.json')
      if (!Array.isArray(catalog) || !catalog.length) throw new Error('No sets in /library.json')
      return catalog
    } catch (error) {
      await new Promise((retry) => showLoadError(error, retry))
      $('loading').replaceChildren(...preparing)
    }
  }
}
if (usesHash(location)) {
  window.addEventListener('hashchange', () => location.reload())
}
const books = await loadLibrary()
const route = readRoute(new URL(location.href))
const book = books.find((x) => x.id === route.id) || books[0]
const { first, last } = book,
  pageCount = last - first + 1,
  defender = book.id === '10317',
  reading = book.mode === 'diagram'
const guided = book.guided
const manualURL = book.externalManual || import.meta.env.EXTERNAL_MANUALS?.includes(book.id)
  ? 'https://www.lego.com/en-us/service/building-instructions/' + book.id
  : null
if (manualURL) label('manual', 'Open the original instructions in a new tab (M)')
selectBook(book.id)
document.body.classList.toggle('reading', reading)
document.body.classList.toggle('guided', !!guided)
libraryButton(books, book, () => {
  hideMenu()
  setPlaying(false)
})
document.title = 'Brickplay · ' + book.title
document.querySelector('#pagebutton em').textContent = '/ ' + last
$('timeline').min = first
$('timeline').max = last + 1
const storeKey = defender ? 'brickplay:10317:v1' : 'brickplay:' + book.id + ':' + book.revision
let saved = {}
try {
  saved = JSON.parse(localStorage.getItem(storeKey) || '{}')
} catch {}
let {
  rate = 1,
  sound = false,
  stopAt = 'finish',
  highlight = true,
  highlightStyle = 0,
  whole = false,
  collapsed = false,
  manual = false,
  returnManual = null,
  version = defender ? 291 : last,
  overview = !reading,
  position = 0,
  guideCamera = null,
  previewCamera = null,
} = saved
if (manualURL) {
  manual = false
  returnManual = null
}
if (!Number.isInteger(highlightStyle) || !highlightStyles[highlightStyle]) highlightStyle = 0
let pageSelected = false,
  playing = false,
  timer = 0,
  view,
  data,
  tick,
  page,
  previous,
  previewTick,
  menuButton,
  lastFrame = 0,
  saveTimer
// The Wrangler has a shared chassis, alternative finishes and a shared display.
const editions = book.id === '77984' ? book.editions : null
const bagCount = book.bags ?? (editions ? 24 : 15)
let edition =
  editions && Object.hasOwn(editions, saved.edition) ? saved.edition : editions ? '12' : null
const choices = editions ? ['12', '10', '29', '18'] : []
function changeEdition(id, start = false) {
  edition = id
  if (start) go(editions[id][0], true)
  else preview(last, true)
}
function routePage(p, direction) {
  if (!editions) return p + direction
  const [firstPage, lastPage] = editions[edition]
  if (direction > 0 && p === 285) return firstPage
  if (direction > 0 && p === lastPage) return 352
  if (direction < 0 && p === 352) return lastPage
  if (direction < 0 && p === firstPage) return 285
  return p + direction
}
const variants = !defender
  ? { [last]: 'Complete model' }
  : { 291: 'Expedition', 299: 'Bulge hood · A', 306: 'Sleek hood · B' }
const thumb = thumbnailer()
const cameraChanged = () => {
  $('reset').classList.toggle('active', !inspection && !!view?.state())
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 120)
}
function save() {
  if (!view) return
  if (overview) previewCamera = view.state()
  else guideCamera = view.state()
  try {
    localStorage.setItem(
      storeKey,
      JSON.stringify({
        rate,
        sound,
        stopAt,
        highlight,
        highlightStyle,
        whole,
        collapsed,
        manual,
        returnManual,
        version,
        overview,
        position,
        edition,
        bookmark: page && [page.page, position - page.start],
        guideCamera,
        previewCamera,
      }),
    )
  } catch {}
}
window.addEventListener('pagehide', save)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) setPlaying(false)
})
function toast(s) {
  $('note').textContent = s
  visible('note', true)
  clearTimeout(timer)
  timer = setTimeout(() => visible('note', false), 2000)
}
function placesBrick(move, from, to) {
  const landing = move.index + placementTime
  return (
    sound &&
    !reading &&
    from < landing &&
    to >= landing &&
    move.moving.length > 0 &&
    !move.event.remove &&
    !move.event.check
  )
}
function isEnd(t) {
  return Object.hasOwn(variants, t.pg.page) && t.index === t.pg.end - 1
}
function playerUI() {
  if ($('play').dataset.playing !== String(playing)) {
    $('play').dataset.playing = String(playing)
    $('play').innerHTML = icon(playing ? 'Pause' : 'Play')
  }
  $('stop').disabled = !playing && (reading ? position === 0 : position <= 0.001)
  label(
    'play',
    playing
      ? 'Pause (Space)'
      : position === 0
        ? 'Play from page ' + first + ' (Space)'
        : pageSelected
          ? 'Play page ' + page.page + ' (Space)'
          : isEnd(tick) && position === page.end
            ? 'Replay build (Space)'
            : 'Play (Space)',
  )
  $('rate').textContent = rate + '×'
  $('manual').classList.toggle('active', manual)
  if (!manualURL) $('manual').setAttribute('aria-pressed', manual)
  $('prev').disabled = page.page === first
  $('next').disabled = page.page === last
  $('rew').disabled = reading ? tick.index === 0 : position <= 0.001
  $('fwd').disabled = reading ? tick.index === data.ticks.length - 1 : position >= data.ticks.length
}
function setPlaying(value) {
  playing = value
  lastFrame = 0
  if (playing) {
    if (sound && !reading) enableAudio()
    if (rate >= 8 && !manual && !reading) tray()
  } else if (!overview && !manual) tray()
  playerUI()
  save()
}
function changeMode(next) {
  if (overview === next) return
  save()
  if (!guided && !next && !position && previewCamera && !guideCamera) guideCamera = previewCamera
  if (!next && returnManual !== null) {
    manual = returnManual
    returnManual = null
  }
  overview = next
  view.restore(overview ? previewCamera : guideCamera)
  previous = null
  cameraChanged()
}
// The opening view is independent of the saved page, finish and guide camera.
const openingVersion = defender ? 291 : last
let finishAfterInspection = false
function finishedModel() {
  if (reading) return
  if (inspection) {
    finishAfterInspection = true
    inspection.close()
    return
  }
  hideMenu()
  if (!overview) returnManual = manual
  manual = false
  preview(openingVersion, true)
}
function viewButton() {
  if (reading) return
  const showModel = !overview || !!inspection
  const text = showModel ? 'Finished model' : position > 0 ? 'Back to build' : 'Start build'
  if ($('back').dataset.action === text) return
  $('back').dataset.action = text
  $('back').innerHTML = icon(showModel ? 'Box' : position > 0 ? 'ArrowLeft' : 'Play') + text
  $('back').dataset.tooltip = text + ' (V)'
  visible('back', true)
}
function preview(v, resetCamera = false) {
  setPlaying(false)
  changeMode(true)
  if (resetCamera || version !== v) {
    previewCamera = null
    view.restore(null)
    cameraChanged()
  }
  version = v
  previous = null
  refresh()
  save()
}
function sourceLabel(pg) {
  return 'Book ' + pg.sourceBook + ' · p. ' + pg.sourcePage + (pg.bag ? ' · Bag ' + pg.bag : '')
}
function stepTitle(t) {
  if (guided && t.event.n) {
    const prefix = t.pg.section === book.title ? '' : t.pg.section + ' · '
    return prefix + (t.event.action === 'Detail' ? 'Detail ' : 'Step ') + t.event.n
  }
  if (!defender && !t.event.n) return t.pg.title
  if (t.event.n) return 'Step ' + t.event.n
  return t.pg.page >= 240
    ? 'Choose a version'
    : t.pg.page === 20
      ? t.event === t.pg.events[0]
        ? 'Pickaxe'
        : 'Shovel'
      : t.pg.page === 21
        ? t.event === t.pg.events[0]
          ? 'Hammer'
          : 'Axe'
        : 'Sand plates'
}
function manualSheet() {
  return overview && guided ? data.page(version) : page
}
function diagram() {
  $('workspace').classList.toggle('with-manual', manual)
  visible('guide', manual)
  if (!manual) return
  const sheet = manualSheet()
  $('diagram').src = asset('/pages/' + sheet.page + '.webp')
  const label = sheet.sourceBook
    ? 'Book ' + sheet.sourceBook + ' · PDF page ' + sheet.sourcePage
    : 'Page ' + sheet.page
  $('guide').querySelector('.caption').textContent = label + '  ·  ' + sheet.title
}
function tray() {
  if (reading) return
  const event = tick.event
  if (playing && rate >= 8 && !(editions ? [284, 285] : [240, 241]).includes(page.page)) {
    $('partstoggle').textContent = 'Pause to inspect parts'
    $('partstoggle').disabled = true
    visible('tray', false)
    return
  }
  if (editions && [284, 285].includes(page.page)) {
    $('partstoggle').disabled = true
    $('partstoggle').textContent = 'Choose your Jeep'
    $('tray').replaceChildren()
    for (const id of choices) {
      const b = document.createElement('button')
      b.className = 'finish'
      b.textContent = '#' + id
      b.onclick = () => changeEdition(id, true)
      $('tray').append(b)
    }
    visible('tray', true)
    return
  }
  if (defender && [240, 241].includes(page.page)) {
    $('partstoggle').disabled = true
    $('partstoggle').textContent = 'Choose your finish'
    $('tray').innerHTML = ''
    for (const [n, label] of [
      [242, 'Expedition'],
      [292, 'Bulge A'],
      [300, 'Sleek B'],
    ]) {
      const b = document.createElement('button')
      b.className = 'finish'
      b.textContent = label
      b.onclick = () => go(n, true)
      $('tray').append(b)
    }
    visible('tray', true)
    return
  }
  const parts = new Map()
  for (const frame of data.ticks.slice(event.start, event.end)) {
    const [part] = frame.pieces
    if (!part || event.batch) continue
    const key = frame.pieces.map((piece) => piece.h.key).join('+')
    if (!parts.has(key)) {
      const display =
        frame.pieces.length === 1
          ? part
          : {
              ...part,
              members: frame.pieces,
              id: frame.pieces.map((piece) => piece.id).join(' + '),
              name: guided
                ? 'Minifigure assembly'
                : editions && event.n === 408
                  ? 'Windshield wiper'
                  : event.n === 418
                    ? 'Reused support'
                    : event.n === 109
                      ? 'Universal joint'
                      : 'Hinge plate',
            }
      parts.set(key, { part: display, count: 0 })
    }
    parts.get(key).count++
  }
  const action = event.label || event.action || (event.join ? 'Attach assembly' : '')
  const total = event.end - event.start
  const title = action || 'Parts for ' + stepTitle(tick).toLowerCase() + ' · ' + total
  $('partstoggle').innerHTML =
    title + (parts.size && !event.batch ? icon(collapsed ? 'ChevronUp' : 'ChevronDown') : '')
  $('partstoggle').disabled = (!parts.size && !event.manual) || !!event.batch
  $('tray').replaceChildren()
  visible('tray', !collapsed && !!parts.size && !event.batch)
  if (!collapsed && !event.batch)
    for (const { part, count } of parts.values()) {
      const b = document.createElement('button')
      b.setAttribute('aria-label', count + ' × ' + part.paint + ' · ' + part.name)
      b.innerHTML = '<img alt="" src="' + thumb(part) + '"><small>' + count + '×</small>'
      if (tick.pieces[0]?.h === part.h) b.className = 'selected'
      b.onclick = () => {
        setPlaying(false)
        modal(
          'Part details',
          'small',
          '<div style="text-align:center"><img style="width:180px" src="' +
            thumb(part) +
            '"><h3>' +
            escapeText(part.name) +
            '</h3><p>' +
            escapeText(part.paint) +
            ' · ' +
            count +
            '× in this step</p><p>Part ' +
            part.id.replace(/@|\.dat/g, '') +
            '</p><button class="primary" id="locate">Show placement</button></div>',
        )
        click('locate', () => {
          $('modal').close()
          seek(part.tick + 1)
          view.focus()
        })
      }
      $('tray').append(b)
    }
  const active = $('tray').querySelector('.selected')
  if (active) $('tray').scrollLeft = Math.max(0, active.offsetLeft - $('tray').clientWidth / 2 + 35)
}
function refresh() {
  const i = clamp(Math.ceil(position) - 1, 0, data.ticks.length - 1)
  tick = data.ticks[i]
  page = tick.pg
  if (!overview && page.edition && !(page.edition === '29' && edition === '18')) {
    edition = page.edition
  }
  // Resolve shared #18/#29 markings before the tray reads the current parts.
  if (editions && edition !== data.state.edition) view.setEdition(edition)
  const n = page.page,
    off = position - page.start,
    len = page.end - page.start
  const progress = clamp(n + off / len, first, last + 1)
  $('timeline').value = progress
  $('timeline').setAttribute('aria-valuetext', 'Page ' + n + ' · ' + stepTitle(tick))
  $('fill').style.width = ((progress - first) * 100) / pageCount + '%'
  $('local').max = len
  $('local').value = off
  $('local').style.setProperty('--pc', (off / len) * 100 + '%')
  if (previous !== tick) {
    const changedPage = previous?.pg !== page
    previous = tick
    previewTick = data.ticks[data.page(version).end - 1]
    $('page').textContent = n
    $('pagetitle').textContent = guided ? page.section : page.title
    $('status').textContent = overview
      ? 'Model preview'
      : !defender && !editions && (!guided || !page.bag)
        ? 'Build guide'
        : page.bag
          ? 'Bag ' + page.bag + ' of ' + bagCount
          : 'Build options'
    $('name').textContent = overview
      ? editions
        ? 'Jeep #' + edition
        : variants[version]
      : page.title
    const pieceCount = page.physicalPieces ?? page.pieces
    $('meta').innerHTML = overview
      ? defender
        ? '2,335 pieces <b>·</b> 15 bags'
        : editions || guided
          ? '3D reconstruction · ' + pageCount + ' pages'
          : pageCount + ' pages · ' + data.bricks.length + ' parts'
      : pieceCount
        ? pieceCount + ' ' + (pieceCount === 1 ? 'piece' : 'pieces') + ' on this page'
        : tick.event.action || 'Attach assembly'
    viewButton()
    visible('fine', !overview)
    const chooseJeep = editions && [284, 285].includes(n)
    $('workspace').classList.toggle('choosing-jeep', !!chooseJeep && !overview)
    visible('parts', !overview && (!manual || chooseJeep))
    visible('hints', overview && !manual)
    visible('focus', !overview)
    $('step').textContent = stepTitle(tick)
    $('brick').textContent = guided
      ? sourceLabel(page)
      : 'Move ' + (i - page.start + 1) + ' / ' + len
    if (!overview && (!manual || chooseJeep)) tray()
    if (changedPage) diagram()
    playerUI()
  }
  view.draw(overview ? previewTick : tick, overview ? 1 : position - i, overview)
}
function seek(pos, run = false) {
  pageSelected = false
  changeMode(false)
  position = clamp(pos, 0, data.ticks.length)
  refresh()
  setPlaying(run)
}
function go(p, run = false) {
  const pg = data.page(clamp(p, first, last))
  seek(run || reading ? pg.start + 0.001 : pg.end, run)
  pageSelected = !run
  playerUI()
}
function play() {
  if (playing) {
    setPlaying(false)
    return
  }
  if (pageSelected) {
    go(page.page, true)
    return
  }
  if (isEnd(tick) && position >= page.end)
    seek(
      data.page(!defender ? first : page.page === 291 ? 12 : page.page === 299 ? 292 : 300).start +
        0.001,
      true,
    )
  else if (overview && position === 0) seek(0.001, true)
  else seek(position, true)
}
function advance(delta) {
  if (reading) return seek(clamp(tick.index + delta, 0, data.ticks.length - 1) + 0.001)
  if (delta > 0) {
    const from = position
    const nextPage = routePage(page.page, 1)
    if (editions && position >= page.end && nextPage !== page.page + 1)
      seek(data.page(nextPage).start + 1)
    else seek(Math.floor(position + 0.00001) + 1)
    if (placesBrick(tick, from, position)) {
      enableAudio()
      playSnap()
    }
    return
  }
  if (editions && position <= page.start + 1 && routePage(page.page, -1) !== page.page - 1)
    return go(routePage(page.page, -1))
  seek(Math.ceil(position) - 1)
}
function animate(time) {
  if (playing) {
    const dt = lastFrame ? Math.min(0.25, (time - lastFrame) / 1000) : 0
    // Account for the time spent in each move, including dropped frames.
    let remaining = dt * rate
    let placed = false
    while (remaining > 0 && playing) {
      if (editions && Number.isInteger(position) && position > 0) {
        const prev = data.ticks[position - 1].pg
        if (prev.end === position && routePage(prev.page, 1) !== prev.page + 1)
          position = data.page(routePage(prev.page, 1)).start
      }
      const old = data.ticks[Math.floor(position)]
      if (!old) {
        setPlaying(false)
        break
      }
      const duration = reading
        ? 4
        : old.event.action === 'Compare versions'
          ? 4
          : old.event.action
            ? 1.65
            : old.join || old.event.batch
              ? 1.26
              : 0.82
      const next = Math.min(old.index + 1, position + remaining / duration)
      placed ||= placesBrick(old, position, next)
      remaining = next === old.index + 1 ? remaining - (next - position) * duration : 0
      position = next
      if (
        next === old.index + 1 &&
        ((editions && old.pg.page === 285 && next === old.pg.end) ||
          isEnd(old) ||
          (stopAt === 'step' && next === old.event.end) ||
          (stopAt === 'page' && next === old.pg.end))
      ) {
        setPlaying(false)
        if (isEnd(old))
          toast('Build complete · ' + (editions ? 'Jeep #' + edition : variants[old.pg.page]))
      }
    }
    // A dropped frame can cross several placements. Avoid stacking their clicks.
    if (placed) playSnap()
    if (playing) lastFrame = time
    refresh()
    if (!playing) save()
  } else view.draw(overview ? previewTick : tick, overview ? 1 : position - tick.index, overview)
  requestAnimationFrame(animate)
}
function modal(title, kind, html) {
  hideMenu()
  setPlaying(false)
  $('modal').className = kind
  $('modalhead').querySelector('h2').textContent = title
  $('content').innerHTML = html
  $('modal').showModal()
  $('content').scrollTop = 0
}
function pageThumbnail(number) {
  if (manualURL) return ''
  return '<img loading="lazy" alt="" src="' + asset('/thumb/' + number + '.webp') + '">'
}
function browse() {
  modal(
    'Build pages',
    '',
    '<div class="tools">' +
      (guided
        ? '<select id="jumpType" aria-label="Go to"><option value="">Page</option></select>'
        : '<label for="jump">Go to page</label>') +
      '<input id="jump" aria-label="Number" type="number" min="' +
      first +
      '" max="' +
      last +
      '" value="' +
      page.page +
      '"><button id="submit" class="primary">Go</button><div class="grow"></div><select aria-label="Filter pages" id="bag"><option value="0">All pages</option>' +
      (guided
        ? Array.from(
            { length: book.books },
            (_, i) => '<option value="book-' + (i + 1) + '">Book ' + (i + 1) + '</option>',
          ).join('')
        : '') +
      Array.from(
        { length: bagCount },
        (_, i) => '<option value="' + (i + 1) + '">Bag ' + (i + 1) + '</option>',
      ).join('') +
      (defender ? '<option value="-1">Versions</option>' : '') +
      '</select></div><div id="grid"></div>',
  )
  const choose = (p) => {
    $('modal').close()
    go(p)
  }
  const grid = $('grid')
  function render() {
    const filter = $('bag').value
    const bag = Number(filter)
    grid.replaceChildren()
    for (const pg of data.pages) {
      if (filter.startsWith('book-') && filter !== 'book-' + pg.sourceBook) continue
      if (bag && (bag === -1 ? pg.page < 240 : pg.bag !== bag)) continue
      const b = document.createElement('button')
      b.innerHTML =
        pageThumbnail(pg.page) +
        '<b>Page ' +
        pg.page +
        '</b><small>' +
        pg.title +
        (guided ? '</small><small>' + sourceLabel(pg) : '') +
        '</small>'
      b.onclick = () => choose(pg.page)
      if (pg === page) b.className = 'selected'
      grid.append(b)
    }
    grid.scrollTop = 0
    grid.querySelector('.selected')?.scrollIntoView({ block: 'center' })
  }
  $('bag').hidden = !defender && !editions && !guided
  $('bag').onchange = render
  const stepIndex = new Map()
  if (guided) {
    for (const t of data.ticks) {
      if (!t.event.n || t.event.action === 'Detail' || t.index !== t.event.start) continue
      const section = t.pg.section
      if (!stepIndex.has(section)) {
        stepIndex.set(section, new Map())
        $('jumpType').add(new Option(section + ' step', section))
      }
      stepIndex.get(section).set(t.event.n, t.index)
    }
    $('jumpType').onchange = () => {
      const steps = stepIndex.get($('jumpType').value)
      $('jump').max = steps ? steps.size : last
      $('jump').value = steps ? 1 : page.page
      $('jump').select()
    }
  }
  click('submit', () => {
    if (!$('jump').reportValidity()) return
    const target = +$('jump').value
    const steps = stepIndex.get($('jumpType')?.value)
    if (!steps) return choose(target)
    $('modal').close()
    seek(steps.get(target) + 0.001)
  })
  $('jump').required = true
  $('jump').onkeydown = (e) => {
    if (e.key === 'Enter') $('submit').click()
  }
  render()
  $('jump').focus()
  $('jump').select()
}
function hideMenu() {
  visible('menu', false)
  menuButton = null
}
function menu(btn, title, rows, up = true) {
  if (menuButton === btn) {
    hideMenu()
    return
  }
  menuButton = btn
  const el = $('menu')
  el.innerHTML = '<div class="label">' + title + '</div>'
  for (const row of rows) {
    if (!row) {
      el.append(document.createElement('hr'))
      continue
    }
    const [text, selected, handler] = row,
      b = document.createElement('button')
    b.innerHTML = text + (selected ? icon('Check') : '')
    b.classList.toggle('active', !!selected)
    if (selected !== null) b.setAttribute('aria-pressed', selected)
    b.onclick = () => {
      hideMenu()
      handler()
      playerUI()
      save()
    }
    el.append(b)
  }
  visible('menu', true)
  const r = btn.getBoundingClientRect()
  el.style.left = clamp(r.left, 9, window.innerWidth - el.offsetWidth - 10) + 'px'
  el.style.top =
    clamp(up ? r.top - el.offsetHeight - 8 : r.bottom + 6, 8, innerHeight - el.offsetHeight - 8) +
    'px'
}
function compareHighlights() {
  if (reading || inspection) return
  modal(
    'Highlight style',
    'highlights',
    '<div id="highlightCaption"></div><div id="highlightGrid"></div>',
  )
  const { images, example, parts } = view.highlightSamples()
  const part = parts[0]
  const description = parts.length === 1 ? part.name : parts.length + ' pieces'
  $('highlightCaption').textContent =
    (example ? 'Example' : 'Current move') + ' · ' + description + ' · Page ' + part.p
  function choose(index) {
    highlight = index !== null
    if (highlight) highlightStyle = index
    view.highlight(highlight, highlightStyle)
    save()
    $('modal').close()
    toast(highlight ? highlightStyles[highlightStyle][0] + ' selected' : 'Highlights off')
  }
  const grid = $('highlightGrid')
  const options = [...highlightStyles, ['No highlight', 'Turn off highlighting during playback']]
  for (const [i, [title, detail]] of options.entries()) {
    const btn = document.createElement('button')
    const off = i === highlightStyles.length
    if (off) btn.id = 'disableHighlight'
    const selected = off ? !highlight : highlight && highlightStyle === i
    btn.setAttribute('aria-pressed', String(selected))
    btn.dataset.tooltip = detail
    btn.innerHTML =
      '<strong>' +
      (off ? '' : '<small>' + String(i + 1).padStart(2, '0') + '</small>') +
      title +
      (selected ? icon('Check') : '') +
      '</strong>'
    const image = images[i]
    image.setAttribute('aria-hidden', 'true')
    btn.prepend(image)
    btn.onclick = () => choose(off ? null : i)
    grid.append(btn)
  }
}
function diagramSettings() {
  menu($('settings'), 'Diagrams', [
    ...(guided
      ? [
          [
            'Pause after each step',
            stopAt === 'step',
            () => (stopAt = stopAt === 'step' ? 'finish' : 'step'),
          ],
          [
            'Pause after each page',
            stopAt === 'page',
            () => (stopAt = stopAt === 'page' ? 'finish' : 'page'),
          ],
        ]
      : []),
    ['Start over', null, () => go(first)],
    ['Build library', null, () => $('library').click()],
  ])
}
function initPlaybackSettings() {
  const button = $('settings')
  const panel = $('playbackSettings')
  const speaker = $('sound')
  function updateSound() {
    $('brickSound').checked = sound
    speaker.setAttribute('aria-pressed', String(sound))
    speaker.dataset.tooltip = sound ? 'Mute sound' : 'Enable sound'
    speaker.innerHTML = icon(sound ? 'Volume2' : 'VolumeX')
  }
  function setSound(enabled) {
    sound = enabled
    updateSound()
    if (sound) {
      enableAudio()
      playSnap()
    }
    save()
  }
  updateSound()
  speaker.onclick = () => setSound(!sound)
  button.popoverTargetElement = panel
  panel.onbeforetoggle = (event) => {
    if (event.newState !== 'open') return
    hideMenu()
    const rect = button.getBoundingClientRect()
    panel.style.setProperty('--bottom', innerHeight - rect.top + 8 + 'px')
    panel.style.setProperty('--right', Math.max(8, innerWidth - rect.right) + 'px')
    for (const radio of panel.querySelectorAll('[name="stopAt"]')) {
      radio.checked = radio.value === stopAt
    }
    $('highlightBricks').checked = highlight
    $('currentHighlight').textContent = highlightStyles[highlightStyle][0]
    $('fullAssembly').checked = whole
    panel.scrollTop = 0
  }
  panel.onchange = ({ target }) => {
    if (target === $('brickSound')) return setSound(target.checked)
    if (target.name === 'stopAt') stopAt = target.value
    if (target === $('highlightBricks')) view.highlight((highlight = target.checked))
    if (target === $('fullAssembly')) view.whole((whole = target.checked))
    save()
  }
  click('chooseHighlight', compareHighlights)
  click('settingsHelp', help)
  if (feedbackEnabled) $('settingsHelp').after(feedbackButton(modal, book.id))
  click('restart', () => {
    panel.hidePopover()
    seek(0.001)
    view.reset()
  })
  document.addEventListener('focusin', ({ target }) => {
    if (panel.matches(':popover-open') && !panel.contains(target) && target !== button)
      panel.hidePopover()
  })
  window.addEventListener('resize', () => panel.hidePopover())
}
function help() {
  showHelp()
  if (feedbackEnabled) {
    const button = feedbackButton(modal, book.id)
    button.className = 'pill'
    $('content').append(button)
  }
}
function showHelp() {
  const inspectHelp =
    '<p>Click a brick to lift out its section. Click again to separate it, then open smaller sections or select a part. Play or scrub Build order to put the pieces back together. Esc returns to the paused build.</p>'
  if (manualURL)
    return modal(
      'Using Brickplay',
      'small',
      '<p>Press Space to play or pause. Use the arrows to move one brick at a time, Shift with an arrow to change pages and G to browse pages.</p>' +
        '<p>Drag to orbit, scroll or pinch to zoom and press R to reset the view. Use V to switch between the finished model and your build.</p>' +
        inspectHelp +
        '<p>Brickplay is an independent viewer. Models and placement sequences are approximate. Press M to open the <a href="' +
        manualURL +
        '" target="_blank" rel="noopener">original instructions</a> in a new tab.</p><p><a href="' +
        asset('/credits.txt') +
        '" target="_blank" rel="noopener">Model and LDraw credits</a></p>',
    )
  if (!defender)
    return modal(
      'Using Brickplay',
      'small',
      '<p>Use G to browse pages, Space to play or pause and Esc to pause. Drag to move the view and scroll to zoom.</p><p>' +
        (guided
          ? 'This is an approximate 3D reconstruction. Press M for the original diagrams and G to browse the books or jump to a printed step within a section. Use the arrows to move one brick at a time and Shift with an arrow to change pages. <a href="' +
            asset('/credits.txt') +
            '" target="_blank">Model and LDraw credits</a>'
          : reading
            ? 'This guide contains diagrams only. Play advances four seconds per page at normal speed.'
            : editions
              ? 'This is an approximate reconstruction. Use the original diagrams (M) for exact placement, stickers, steering and flexible parts. Choose a Jeep on pages 284–285. The East Dock sign and display follow each finish. <a href="' +
                asset('/credits.txt') +
                '" target="_blank">LDraw credits</a>'
              : 'The 3D order comes from the imported model. Compare each step with the original diagram using M. Right-drag to pan.') +
        '</p>' +
        (reading ? '' : inspectHelp),
    )
  modal(
    'Using Brickplay',
    'small',
    '<p>Play starts on page 12. Use the long timeline to jump between pages. The short one scrubs through the moves on this page.</p>' +
      inspectHelp +
      '<p>Drag to orbit, right-drag to pan, and scroll to zoom. On touchscreens, use two fingers to pan and pinch. Select Reset view or press R to resume automatic framing.</p>' +
      [
        ['Play or pause', 'Space'],
        ['Pause immediately', 'Esc'],
        ['Previous or next brick', '←  →'],
        ['Previous or next page', 'Shift + ←  →'],
        ['Replay page', 'P'],
        ['Finished model / build', 'V'],
        ['Browse pages', 'G'],
        ['Original diagram', 'M'],
        ['Compare highlight styles', 'H'],
        ['Focus on placement', 'C'],
        ['Reset view', 'R'],
        ['Full screen', 'F'],
      ]
        .map(([a, b]) => '<div class="option">' + a + '<kbd>' + b + '</kbd></div>')
        .join('') +
      '<p>At pages 240–241, pick a finish. Playback stops at the end of that version. Use the diagram for sticker positions, build orientation and flexible pieces. The optional hoods and engine wire are reconstructed.</p><p>Model by Florent Faramond (Makou), adapted for this viewer. <a href="' +
      asset('/credits.txt') +
      '" target="_blank">LDraw credits and licenses</a>. Unofficial viewer for your own manual.</p><button id="inventory" class="pill">View parts inventory</button>',
  )
  click('inventory', () => manualPage(307))
}
function manualPage(p) {
  if (manualURL) {
    setPlaying(false)
    window.open(manualURL, '_blank', 'noopener,noreferrer')
    return
  }
  modal(
    'Manual · Page ' + p,
    'big',
    '<img id="large" alt="Manual page ' + p + '" src="' + asset('/pages/' + p + '.webp') + '">',
  )
  click('large', () => $('large').classList.toggle('large'))
  const head = $('modalhead').querySelector('h2')
  for (const d of [-1, 1]) {
    const b = document.createElement('button')
    const destination = routePage(p, d)
    b.innerHTML = icon(d > 0 ? 'ChevronRight' : 'ChevronLeft')
    b.setAttribute('aria-label', d > 0 ? 'Next diagram' : 'Previous diagram')
    b.disabled = destination < first || destination > book.end
    b.onclick = () => {
      if (destination <= last) go(destination)
      manualPage(destination)
    }
    head.append(b)
  }
}
function showCamera() {
  const cube = $('cube')
  view.controls.object.updateMatrixWorld()
  const matrix = view.controls.object.matrixWorldInverse.clone()
  matrix.setPosition(0, 0, 0)
  const arr = matrix.elements.map((x, i) => (i === 1 || i === 4 || i === 6 || i === 9 ? -x : x))
  cube.style.transform = 'matrix3d(' + arr.join(',') + ')'
}
function cubeUI() {
  const faces = [
    ['Front', 'Y', 0, 0, 0, 1],
    ['Right', 'Y', 90, 1, 0, 0],
    ['Back', 'Y', 180, 0, 0, -1],
    ['Left', 'Y', -90, -1, 0, 0],
    ['Top', 'X', 90, 0, 1, 0.0001],
    ['Base', 'X', -90, 0, -1, 0.0001],
  ]
  for (const [name, axis, angle, x, y, z] of faces) {
    const b = document.createElement('button')
    b.className = 'face'
    b.textContent = name
    b.dataset.tooltip = name + ' view'
    b.style.transform = 'rotate' + axis + '(' + angle + 'deg) translateZ(30px)'
    b.onclick = () => {
      const { object: camera, target } = view.controls
      const dist = camera.position.distanceTo(target)
      camera.position.set(x, y, z).multiplyScalar(dist).add(target)
      view.controls.update()
      view.controls.dispatchEvent({ type: 'start' })
    }
    $('cube').append(b)
  }
  view.controls.addEventListener('change', showCamera)
  showCamera()
}
let inspection
function initInspection() {
  const spread = $('spread')
  const showSpread = (n) => {
    spread.value = n
    spread.style.setProperty('--spread', spread.value + '%')
    spread.setAttribute('aria-valuetext', spread.value + '% exploded')
  }
  const rebuild = $('rebuild')
  function describe({ bricks, count, index, solo, spread, depth, sections, progress, playing }) {
    if (count) rebuild.max = count
    rebuild.value = progress
    rebuild.style.setProperty('--pc', (progress / rebuild.max) * 100 + '%')
    const placed = Math.floor(progress)
    $('rebuildCount').textContent = placed + ' / ' + rebuild.max
    rebuild.setAttribute('aria-valuetext', placed + ' of ' + rebuild.max + ' placed')
    if (!bricks) return
    const part = bricks[0],
      end = bricks.at(-1)
    const group = bricks.length > 1
    $('inspectLevel').textContent =
      (group ? 'Section' : 'Part') + ' inspection · Level ' + (depth + 1)
    $('inspectName').textContent = group ? bricks.length + ' pieces' : part.name
    $('inspectDetail').textContent = group
      ? 'Click the section to separate it'
      : [part.paint, 'Part ' + part.id.replace(/@|\.dat/g, '')].filter(Boolean).join(' · ')
    $('inspectStep').textContent =
      (part.p === end.p ? 'Page ' + part.p : 'Pages ' + part.p + '–' + end.p) +
      (part.n && end.n
        ? part.n === end.n
          ? ' · Step ' + part.n
          : ' · Steps ' + part.n + '–' + end.n
        : '')
    const unit = sections ? 'Section' : 'Part'
    $('inspectCount').textContent = unit + ' ' + (index + 1) + ' of ' + count
    $('inspectPrev').setAttribute('aria-label', 'Previous ' + unit.toLowerCase() + ' (←)')
    $('inspectNext').setAttribute('aria-label', 'Next ' + unit.toLowerCase() + ' (→)')
    $('rebuildPlay').innerHTML = icon(playing ? 'Pause' : 'Play')
    $('rebuildPlay').setAttribute('aria-label', playing ? 'Pause build order' : 'Play build order')
    $('solo').textContent = solo ? 'Show group' : 'Isolate part'
    $('solo').setAttribute('aria-pressed', String(solo))
    visible('inspectNav', count > 1)
    visible('inspectSliders', !solo && count > 1)
    visible('inspectOpen', group && !solo)
    visible('solo', solo || (!group && count > 1))
    showSpread(progress === count ? 0 : spread * 100)
  }
  view.onPick((part) => {
    if (inspection) return
    hideMenu()
    setPlaying(false)
    const prevFocus = document.activeElement
    $('workspace').classList.remove('with-manual')
    document.body.classList.add('inspecting')
    $('library').disabled = true
    $('player').inert = true
    visible('inspectInfo', true)
    visible('inspector', true)
    $('reset').classList.remove('active')
    inspection = view.inspect(part, describe, () => {
      inspection = null
      document.body.classList.remove('inspecting')
      $('library').disabled = false
      $('workspace').classList.toggle('with-manual', manual)
      $('player').inert = false
      visible('inspectInfo', false)
      visible('inspector', false)
      prevFocus?.focus({ preventScroll: true })
      cameraChanged()
      viewButton()
      if (finishAfterInspection) {
        finishAfterInspection = false
        // Let the renderer finish restoring the original instances first.
        queueMicrotask(finishedModel)
      }
    })
    viewButton()
    $('leaveInspect').focus({ preventScroll: true })
  })
  click('inspectPrev', () => inspection?.shift(-1))
  click('inspectNext', () => inspection?.shift(1))
  click('inspectOpen', () => inspection?.open())
  click('inspectUp', () => inspection?.back())
  click('rebuildPlay', () => inspection?.play())
  rebuild.oninput = () => inspection?.scrub(+rebuild.value)
  click('solo', () => inspection?.toggle())
  click('leaveInspect', () => inspection?.close())
  click('assemble', () => inspection?.changeSpread(0))
  click('explode', () => inspection?.changeSpread(1))
  spread.oninput = () => inspection?.changeSpread(+spread.value / 100)
}
function initUI() {
  if (reading) {
    label('rew', 'Previous instruction (←)')
    label('fwd', 'Next instruction (→)')
    label('reset', 'Reset zoom and position (R)')
    if (guided) {
      label('focus', 'Fit the current step (C)')
      label('reset', 'Show the full page (R)')
    }
  }
  // Pause on press, even if a frame renders between pointer down and up.
  let pausedOnPress = false
  $('play').onpointerdown = (e) => {
    if (e.button !== 0) return
    pausedOnPress = playing
    if (playing) {
      $('play').setPointerCapture(e.pointerId)
      setPlaying(false)
    }
  }
  click('play', (e) => {
    if (!e.detail || !pausedOnPress) play()
    pausedOnPress = false
  })
  click('stop', () => seek(0))
  click('rew', () => advance(-1))
  click('fwd', () => advance(1))
  click('prev', () => go(routePage(page.page, -1), playing))
  click('next', () => go(routePage(page.page, 1), playing))
  click('pagebutton', browse)
  if (reading) label('home', 'Build library')
  click('home', () => (reading ? $('library').click() : finishedModel()))
  click('back', () => {
    if (!overview || inspection) return finishedModel()
    if (!position) return play()
    changeMode(false)
    refresh()
    save()
  })
  click('chapter', () =>
    menu(
      $('chapter'),
      overview ? 'Preview model' : 'Build guide',
      [
        ...(overview
          ? editions
            ? choices.map((id) => ['Jeep #' + id, edition === id, () => changeEdition(id)])
            : Object.entries(variants).map(([p, name]) => [name, version === +p, () => preview(+p)])
          : [['All pages', null, browse]]),
        null,
        [
          overview ? (position > 0 ? 'Resume build' : 'Start on page ' + first) : 'Play this page',
          null,
          () => (overview ? play() : go(page.page, true)),
        ],
        ...(editions
          ? choices.map((id) => [
              'Build Jeep #' + id + ' · ' + editions[id][0],
              null,
              () => changeEdition(id, true),
            ])
          : []),
        ...(defender
          ? [
              ['Expedition · 242', null, () => go(242)],
              ['Bulge hood · 292', null, () => go(292)],
              ['Sleek hood · 300', null, () => go(300)],
            ]
          : []),
      ],
      false,
    ),
  )
  click('partstoggle', () => {
    if (tick.event.manual) return manualPage(page.page)
    collapsed = !collapsed
    tray()
    save()
  })
  click('replay', () => go(page.page, true))
  click('speed', () =>
    menu(
      $('speed'),
      'Playback speed',
      [0.25, 0.5, 0.75, 1, 1.5, 2, 4, 8, 10, 15, 20].map((x) => [
        x + '×',
        x === rate,
        () => {
          rate = x
          if (!overview && !manual) tray()
        },
      ]),
    ),
  )
  if (reading) click('settings', diagramSettings)
  else initPlaybackSettings()
  click('highlights', compareHighlights)
  click('help', help)
  click('manual', () => {
    if (reading) return
    if (manualURL) return manualPage(page.page)
    manual = !manual
    if (overview) returnManual = null
    previous = null
    refresh()
    save()
  })
  click('guideClose', () => $('manual').click())
  click('diagram', () => manualPage(manualSheet().page))
  click('expand', () => manualPage(manualSheet().page))
  click('zoomIn', () => view.zoom(0.82))
  click('zoomOut', () => view.zoom(1 / 0.82))
  click('focus', () => view.focus())
  click('reset', () => view.reset())
  click('fullscreen', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      toast('Full screen is unavailable in this browser')
    }
  })
  document.onfullscreenchange = () => {
    $('fullscreen').innerHTML = icon(document.fullscreenElement ? 'Minimize' : 'Maximize')
    label('fullscreen', document.fullscreenElement ? 'Exit full screen (F)' : 'Full screen (F)')
  }
  click('close', () => $('modal').close())
  $('modal').onclick = (e) => {
    if (e.target === $('modal')) $('modal').close()
  }
  document.addEventListener('pointerdown', (e) => {
    if (!$('menu').contains(e.target) && !menuButton?.contains(e.target)) hideMenu()
  })
  window.addEventListener('resize', hideMenu)
  let bag
  for (const pg of data.pages) {
    if (pg.bag !== bag || (defender && [242, 292, 300].includes(pg.page))) {
      if (bag)
        $('marks').innerHTML +=
          '<b style="left:' + ((pg.page - first) / pageCount) * 100 + '%"></b>'
      bag = pg.bag
    }
  }
  function locate(x) {
    const p = data.page(clamp(Math.floor(x), first, last))
    return p.start + Math.max(0.001, (x - p.page) * (p.end - p.start))
  }
  $('timeline').oninput = (e) => seek(locate(+e.target.value))
  $('timeline').onpointermove = (e) => {
    if (e.pointerType === 'touch') return
    const rect = $('rail').getBoundingClientRect()
    const x = clamp(e.clientX - rect.left, 0, rect.width)
    const p = data.page(Math.min(last, first + Math.floor((x / rect.width) * pageCount)))
    if ($('hover').dataset.page != p.page) {
      $('hover').dataset.page = p.page
      $('hover').innerHTML =
        pageThumbnail(p.page) +
        '<b>Page ' +
        p.page +
        '</b> · ' +
        p.title
    }
    $('hover').style.left = clamp(x - 85, 0, rect.width - 170) + 'px'
    visible('hover', true)
  }
  $('timeline').onpointerleave = () => visible('hover', false)
  $('local').oninput = (e) => seek(page.start + Math.max(0.001, +e.target.value))
  document.addEventListener('keydown', (e) => {
    if (
      $('modal').open ||
      $('buildPicker').matches(':popover-open') ||
      $('playbackSettings').matches(':popover-open')
    )
      return
    if (e.altKey || e.metaKey || e.ctrlKey) return
    if (!reading && e.key.toLowerCase() === 'v') {
      e.preventDefault()
      if (!e.repeat) $('back').click()
      return
    }
    if (inspection) {
      if (e.key === 'Escape') {
        e.preventDefault()
        inspection.close()
      }
      if (e.target === $('rebuild') && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const value = +e.target.value
        inspection.scrub(
          e.key === 'ArrowLeft' ? Math.max(0, Math.ceil(value) - 1) : Math.floor(value) + 1,
        )
      } else if (e.target !== $('spread') && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        inspection.shift(e.key === 'ArrowLeft' ? -1 : 1)
      }
      if (e.code === 'Space' && !e.target.closest('button')) {
        e.preventDefault()
        if (!e.repeat) inspection.play()
      }
      if (e.key.toLowerCase() === 'r') view.reset()
      if (e.key.toLowerCase() === 'f') $('fullscreen').click()
      if (e.key === '+' || e.key === '=') $('zoomIn').click()
      if (e.key === '-') $('zoomOut').click()
      return
    }
    if (e.key === 'Escape') {
      if (playing) setPlaying(false)
      hideMenu()
      return
    }
    if (e.key === ' ' && e.repeat) {
      e.preventDefault()
      return
    }
    if (
      !playing &&
      e.key === ' ' &&
      e.target.matches('button:focus-visible') &&
      !['play', 'stop'].includes(e.target.id)
    )
      return
    const id = {
      ' ': 'play',
      ArrowLeft: e.shiftKey ? 'prev' : 'rew',
      ArrowRight: e.shiftKey ? 'next' : 'fwd',
      r: 'reset',
      g: 'pagebutton',
      h: 'highlights',
      p: 'replay',
      c: 'focus',
      m: 'manual',
      f: 'fullscreen',
      '+': 'zoomIn',
      '=': 'zoomIn',
      '-': 'zoomOut',
    }[e.key.toLowerCase().startsWith('arrow') ? e.key : e.key.toLowerCase()]
    if (id) {
      e.preventDefault()
      if (!$(id).hidden) $(id).click()
    }
  })
  if (!reading) {
    cubeUI()
    initInspection()
  }
}
async function start() {
  data = compile(await loadJSON('/build.json'), edition)
  view = reading ? reader($('stage'), cameraChanged) : await viewer($('stage'), data, cameraChanged)
  if (saved.bookmark && data.page(saved.bookmark[0])) {
    const pg = data.page(saved.bookmark[0])
    position = pg.start + clamp(saved.bookmark[1], 0, pg.end - pg.start)
  }
  if (!Number.isFinite(position) || position > data.ticks.length) position = 0
  let linkedPage
  if (!reading && route.finished) {
    if (!overview) returnManual = manual
    manual = false
    overview = true
    version = openingVersion
    previewCamera = null
  } else if (route.page >= first && route.page <= last) {
    linkedPage = Math.floor(route.page)
    const target = data.page(linkedPage)
    position = reading ? target.start + 0.001 : target.end
    overview = false
    manual = returnManual ?? manual
    returnManual = null
    guideCamera = null
  }
  view.restore(overview ? previewCamera : guideCamera)
  view.highlight(highlight, highlightStyle)
  view.whole(whole)
  cameraChanged()
  initUI()
  refresh()
  $('library').disabled = false
  visible('loading', false)
  if (!reading && route.highlights) compareHighlights()
  // Upgrade old links and consume one-time shortcuts without adding a history entry.
  if (location.protocol !== 'file:' && (route.id || route.page || route.finished || route.highlights)) {
    const url = setURL(location.href, book.id, { page: linkedPage })
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }
  requestAnimationFrame(animate)
}
start().catch(showLoadError)
