import { createElement, MessageSquare } from 'lucide'

const $ = (id) => document.getElementById(id)

export function feedbackButton(modal, set) {
  const button = document.createElement('button')
  button.append(createElement(MessageSquare, { 'aria-hidden': 'true' }), 'Send feedback')
  button.setAttribute('aria-haspopup', 'dialog')
  button.onclick = () => {
    if ($('playbackSettings').matches(':popover-open')) {
      $('playbackSettings').hidePopover()
      $('settings').focus()
    }
    openFeedback(modal, set)
  }
  return button
}

function openFeedback(modal, set) {
  const validSet = typeof set === 'string' && set.length <= 16 && /^[0-9]+(?:-[0-9]+)?$/.test(set)
  modal(
    'Send feedback',
    'small',
    `<form id="feedback" autocomplete="off">
      <label for="feedbackText">Message <span aria-hidden="true" id="feedbackCount">0 / 1,200</span></label>
      <textarea id="feedbackText" minlength="3" maxlength="1200" rows="5" required
        aria-describedby="feedbackPrivacy feedbackStatus" placeholder="What could work better?"></textarea>
      ${validSet ? `<label><input type="checkbox" id="feedbackSet"> Include set number ${set}</label>` : ''}
      <p id="feedbackPrivacy">Brickplay’s developer keeps your feedback for 180 days. Please leave out personal details.</p>
      <p id="feedbackStatus" role="status"></p>
      <div><button type="button" id="feedbackCancel">Cancel</button>
      <button type="submit" class="primary">Send feedback</button></div>
    </form>`,
  )
  const form = $('feedback')
  const field = $('feedbackText')
  const include = $('feedbackSet')
  const status = $('feedbackStatus')
  const send = form.querySelector('[type="submit"]')
  const dialog = $('modal')
  const cancel = $('feedbackCancel')
  cancel.onclick = () => dialog.close()
  if (matchMedia('(pointer: fine)').matches) field.focus()
  else $('close').focus()
  dialog.addEventListener('close', () => form.remove(), { once: true })
  field.oninput = () => {
    $('feedbackCount').textContent = field.value.length.toLocaleString('en-US') + ' / 1,200'
    status.textContent = ''
    field.removeAttribute('aria-invalid')
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (send.disabled) return
    const message = field.value.trim()
    if ([...message].length < 3 || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(message)) {
      status.textContent = 'Enter at least three characters of plain text.'
      field.setAttribute('aria-invalid', 'true')
      field.focus()
      return
    }

    const payload = include?.checked ? { message, set } : { message }
    send.disabled = field.readOnly = true
    if (include) include.disabled = true
    status.textContent = 'Sending…'
    cancel.textContent = 'Close'
    try {
      const response = await fetch('https://api.miguelsolorio.com/brickplay/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      })
      if (!form.isConnected || !dialog.open) return
      if (response.status === 429) {
        status.textContent = 'Too many messages. Try again in 15 minutes.'
        return
      }
      if (response.status !== 201 || (await response.json()).ok !== true) throw new Error()
      if (!form.isConnected || !dialog.open) return
      $('modalTitle').textContent = 'Feedback sent'
      form.replaceChildren(status, cancel)
      status.textContent = 'Thanks for helping improve Brickplay.'
      cancel.className = 'primary'
      cancel.textContent = 'Done'
      cancel.focus()
    } catch {
      status.textContent = 'Couldn’t confirm delivery. Your message is still here.'
    } finally {
      send.disabled = field.readOnly = false
      if (include) include.disabled = false
    }
  }
}
