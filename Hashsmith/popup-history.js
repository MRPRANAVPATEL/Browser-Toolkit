import {historyKey} from './history.js'

const byId = id => document.getElementById(id)
const summary = byId('tab-history')
const list = byId('history-list')
const status = byId('history-status')
const clear = byId('clear-history')
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
})
const masked = '••••••••••••'
const revealed = new Set()
let saveEnabled = true

export function setSaveEnabled(value) {
  saveEnabled = value
}

export async function recordHistory(action, value) {
  if (!saveEnabled && (action === 'generate' || action === 'copy')) return
  const message = {type: 'history', action}
  if (action === 'delete') message.id = value
  else if (action !== 'clear') message.password = value
  try {
    const response = await chrome.runtime.sendMessage(message)
    if (!response?.ok) throw new Error('History update failed')
    status.textContent = ''
  } catch {
    status.textContent = 'Could not update password history.'
  }
}

function element(tag, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

function entryRow(entry, onCopy) {
  const copied = entry.copiedAt !== null
  const row = element('li', '', copied ? 'history-item copied' : 'history-item')
  const meta = element('div', '', 'history-meta')
  meta.append(element('strong', copied ? 'Copied' : 'Generated'))
  meta.append(element('span', dateFormat.format(entry.copiedAt ?? entry.generatedAt)))

  const isRevealed = revealed.has(entry.id)
  const value = element('code', isRevealed ? entry.password : masked)
  value.addEventListener('copy', event => {
    if (event.isTrusted && revealed.has(entry.id) && window.getSelection()?.toString() === entry.password) {
      recordHistory('copy', entry.password)
    }
  })
  const actions = element('div', '', 'history-actions')
  const reveal = element('button', isRevealed ? 'Hide' : 'Show')
  reveal.type = 'button'
  reveal.addEventListener('click', () => {
    if (revealed.delete(entry.id)) {
      value.textContent = masked
      reveal.textContent = 'Show'
    } else {
      revealed.add(entry.id)
      value.textContent = entry.password
      reveal.textContent = 'Hide'
    }
  })
  const copy = element('button', 'Copy')
  copy.type = 'button'
  copy.setAttribute('aria-label', 'Copy saved password')
  copy.addEventListener('click', () => onCopy(entry.password))
  const remove = element('button', 'Delete', 'danger')
  remove.type = 'button'
  remove.setAttribute('aria-label', 'Delete saved password')
  remove.addEventListener('click', () => recordHistory('delete', entry.id))
  actions.append(reveal, copy, remove)
  row.append(meta, value, actions)
  return row
}

export function initializeHistory(onCopy) {
  function render(entries = []) {
    for (const id of revealed) if (!entries.some(entry => entry.id === id)) revealed.delete(id)
    summary.textContent = entries.length ? 'History (' + entries.length + ')' : 'History'
    list.replaceChildren(...entries.map(entry => entryRow(entry, onCopy)))
    clear.disabled = entries.length === 0
    if (!entries.length) list.append(element('li', 'No saved passwords yet.', 'note'))
  }

  let receivedChange = false
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[historyKey]) return
    receivedChange = true
    render(changes[historyKey].newValue)
  })
  chrome.storage.local.get(historyKey).then(state => {
    if (!receivedChange) render(state[historyKey])
  }).catch(() => {
    status.textContent = 'Could not load password history.'
  })
  clear.addEventListener('click', () => recordHistory('clear'))
}
