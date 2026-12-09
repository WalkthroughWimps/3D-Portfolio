// Labs landing page: the Settings dialog. Everything it changes is checked and stored on the server
// (labs/labs-worker.js); this file only shows the forms. The list of sites is in the order the landing page
// shows them: move a site up or down, then Save changes. Each site's name opens it in a new tab.
(() => {
  'use strict'
  const API = '/labs-admin/api/'
  const STATES = [
    ['listed', 'Listed'],
    ['unlisted', 'Unlisted'],
    ['off', 'Off'],
  ]
  const button = document.querySelector('.settings-button')
  const dialog = document.getElementById('labs-settings')
  if (!button || !dialog) return
  const message = dialog.querySelector('.settings-message')
  const signIn = dialog.querySelector('.sign-in')
  const settings = dialog.querySelector('.settings-form')
  const list = dialog.querySelector('.site-list')
  let saved = {}
  let savedOrder = []

  function say(text, error = false) {
    message.textContent = text
    message.classList.toggle('is-error', error)
  }

  async function call(action, options = {}) {
    const response = await fetch(API + action, {
      credentials: 'same-origin',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    let data = {}
    try { data = await response.json() } catch { /* not JSON: the settings service is not on this host */ }
    return { status: response.status, data }
  }

  function show(view) {
    signIn.hidden = view !== 'sign-in'
    settings.hidden = view !== 'settings'
  }

  function row(site) {
    const item = document.createElement('li')
    item.className = 'site-row'
    const name = document.createElement('div')
    name.className = 'site-name'
    const title = document.createElement('a')
    title.className = 'site-link'
    title.href = site.href
    title.target = '_blank'
    title.rel = 'noopener'
    title.textContent = site.title
    const opens = document.createElement('span')
    opens.className = 'visually-hidden'
    opens.textContent = ' (opens in a new tab)'
    title.append(opens)
    const path = document.createElement('small')
    path.textContent = site.href
    name.append(title, path)
    const move = document.createElement('div')
    move.className = 'move-buttons'
    for (const [direction, label, symbol] of [[-1, 'up', '↑'], [1, 'down', '↓']]) {
      const control = document.createElement('button')
      control.type = 'button'
      control.className = 'move-button'
      control.dataset.move = String(direction)
      control.setAttribute('aria-label', `Move ${site.title} ${label}`)
      control.title = `Move ${label}`
      control.textContent = symbol
      move.append(control)
    }
    const choice = document.createElement('div')
    choice.className = 'state-choice'
    choice.setAttribute('role', 'radiogroup')
    choice.setAttribute('aria-label', `${site.title} on Labs`)
    for (const [value, label] of STATES) {
      const option = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = `site-${site.id}`
      input.value = value
      input.checked = site.state === value
      input.disabled = value === 'off' && !site.canTurnOff
      const text = document.createElement('span')
      text.textContent = label
      option.append(input, text)
      choice.append(option)
    }
    item.dataset.id = site.id
    item.append(move, name, choice)
    if (!site.canTurnOff) {
      const note = document.createElement('p')
      note.className = 'site-note'
      note.textContent = 'This site can be listed or unlisted. Switching it off needs a Labs update first.'
      item.append(note)
    }
    return item
  }

  const currentOrder = () => [...list.children].map(item => item.dataset.id)

  // The first row cannot move up and the last cannot move down.
  function updateMoveButtons() {
    const rows = [...list.children]
    rows.forEach((item, index) => {
      item.querySelector('[data-move="-1"]').disabled = index === 0
      item.querySelector('[data-move="1"]').disabled = index === rows.length - 1
    })
  }

  function render(sites) {
    saved = Object.fromEntries(sites.map(site => [site.id, site.state]))
    savedOrder = sites.map(site => site.id)
    list.replaceChildren(...sites.map(row))
    updateMoveButtons()
    show('settings')
  }

  list.addEventListener('click', event => {
    const control = event.target.closest('[data-move]')
    if (!control || control.disabled) return
    const item = control.closest('.site-row')
    const direction = Number(control.dataset.move)
    const neighbour = direction < 0 ? item.previousElementSibling : item.nextElementSibling
    if (!neighbour) return
    if (direction < 0) neighbour.before(item)
    else neighbour.after(item)
    updateMoveButtons()
    // Keep the keyboard on the same button, or on the other one when this one has reached the end of the list.
    ;(control.disabled ? item.querySelector(`[data-move="${-direction}"]`) : control).focus()
    const title = item.querySelector('.site-link').firstChild.textContent
    say(`${title} moved to position ${currentOrder().indexOf(item.dataset.id) + 1} of ${list.children.length}. Save changes to keep it.`)
  })

  async function load() {
    say('Loading…')
    show('none')
    try {
      const session = await call('session')
      if (session.status !== 200) { say('Settings are not available here.', true); return }
      if (!session.data.ready) { say('Settings are not set up on this host yet.', true); return }
      if (!session.data.signedIn) { say(''); show('sign-in'); signIn.elements.username.focus(); return }
      const { status, data } = await call('settings')
      if (status === 200) { say(''); render(data.sites) }
      else if (status === 401) { say(''); show('sign-in'); signIn.elements.username.focus() }
      else say(data.error || 'Settings are not available here.', true)
    } catch {
      say('Could not reach the settings service. Please try again.', true)
    }
  }

  button.addEventListener('click', () => {
    dialog.showModal()
    load()
  })
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() }) // click outside closes
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => { signIn.reset(); say('') })

  signIn.addEventListener('submit', async event => {
    event.preventDefault()
    const submit = signIn.querySelector('button[type=submit]')
    submit.disabled = true
    say('Signing in…')
    try {
      const { status, data } = await call('login', { method: 'POST', body: { username: signIn.elements.username.value, password: signIn.elements.password.value } })
      if (status === 200 && data.signedIn) { signIn.reset(); await load() }
      else { say(data.error || 'Sign-in failed.', true); signIn.elements.password.select() }
    } catch {
      say('Could not reach the settings service. Please try again.', true)
    } finally {
      submit.disabled = false
    }
  })

  settings.addEventListener('submit', async event => {
    event.preventDefault()
    const sites = {}
    for (const input of list.querySelectorAll('input[type=radio]:checked')) {
      const id = input.name.slice('site-'.length)
      if (saved[id] !== input.value) sites[id] = input.value
    }
    const order = currentOrder()
    const orderChanged = order.join() !== savedOrder.join()
    if (!Object.keys(sites).length && !orderChanged) { say('Nothing has changed.'); return }
    const submit = settings.querySelector('button[type=submit]')
    submit.disabled = true
    say('Saving…')
    try {
      const { status, data } = await call('settings', { method: 'PUT', body: orderChanged ? { sites, order } : { sites } })
      if (status === 200) {
        render(data.sites)
        say('Saved. Close this panel to see the updated page.')
        dialog.addEventListener('close', () => location.reload(), { once: true })
      } else if (status === 401) { show('sign-in'); say('Your sign-in has expired. Please sign in again.', true) }
      else say(data.error || 'Could not save.', true)
    } catch {
      say('Could not reach the settings service. Please try again.', true)
    } finally {
      submit.disabled = false
    }
  })

  dialog.querySelector('[data-sign-out]').addEventListener('click', async () => {
    await call('logout', { method: 'POST' }).catch(() => {})
    show('sign-in')
    say('Signed out.')
  })
})()
