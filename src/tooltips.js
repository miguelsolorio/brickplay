// One top-layer tooltip also covers buttons created later in dialogs and menus.
export function initTooltips() {
  const tip = document.createElement('div')
  tip.id = 'tooltip'
  tip.popover = 'manual'
  tip.setAttribute('role', 'tooltip')
  document.body.append(tip)
  const selector = 'button[data-tooltip], button[aria-label]'
  let anchor
  const observer = new ResizeObserver(() => {
    if (anchor && !anchor.getClientRects().length) hide()
  })

  function hide() {
    if (!anchor) return
    observer.disconnect()
    if (anchor.getAttribute('aria-describedby') === tip.id)
      anchor.removeAttribute('aria-describedby')
    anchor = null
    tip.hidePopover()
  }

  function show(control) {
    if (anchor === control) return
    hide()
    if (!control) return
    const text = (control.dataset.tooltip || control.getAttribute('aria-label') || '')
      .trim()
      .replace(/\s+/g, ' ')
    const label = control.innerText.trim().replace(/\s+/g, ' ')
    if (!text || (label && text.toLowerCase() === label.toLowerCase())) return
    anchor = control
    tip.textContent = text
    if (control.dataset.tooltip && !control.hasAttribute('aria-describedby'))
      control.setAttribute('aria-describedby', tip.id)
    tip.showPopover()
    observer.observe(control)

    const rect = control.getBoundingClientRect()
    const gap = 8
    const width = tip.offsetWidth
    const height = tip.offsetHeight
    let x = rect.left + (rect.width - width) / 2
    const panel = control.closest('.toolbar, #playbackSettings, #menu')?.getBoundingClientRect()
    let y = (panel?.top ?? rect.top) - height - gap
    if (panel && panel.left >= width + gap * 2) {
      x = panel.left - width - gap
      y = rect.top + (rect.height - height) / 2
    } else if (y < gap) {
      y = rect.bottom + gap
    }
    tip.style.left = Math.max(gap, Math.min(x, innerWidth - width - gap)) + 'px'
    tip.style.top = Math.max(gap, Math.min(y, innerHeight - height - gap)) + 'px'
  }

  document.addEventListener(
    'pointerenter',
    ({ target, pointerType, buttons }) => {
      if (pointerType !== 'touch' && !buttons && target.matches?.(selector)) show(target)
    },
    true,
  )
  document.addEventListener(
    'pointerleave',
    ({ target }) => {
      if (target === anchor) hide()
    },
    true,
  )
  document.addEventListener('focusin', ({ target }) => {
    // Restoring focus during a popover transition cannot open another popover yet.
    requestAnimationFrame(() => {
      if (target === document.activeElement && target.matches(':focus-visible'))
        show(target.closest(selector))
    })
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('keydown', hide, true)
  document.addEventListener('scroll', hide, true)
  window.addEventListener('resize', hide)
  window.addEventListener('blur', hide)
}
