import {
  allSymbols, bcryptPattern, defaultCost, estimateBits, generatePassphrase, generatePassword,
  strengthOf, validateForHash
} from './password.js'
import {initializeHistory, recordHistory, setSaveEnabled} from './popup-history.js'

const byId = id => document.getElementById(id)
const el = {
  form: byId('options'), password: byId('password'), status: byId('status'),
  copyPassword: byId('copy-password'), hashQuick: byId('hash-quick'),
  toggleVisibility: byId('toggle-visibility'), regenerate: byId('regenerate'), theme: byId('theme'),
  bars: byId('strength-bars'), strength: byId('strength-label'),
  modeRandom: byId('mode-random'), modePassphrase: byId('mode-passphrase'),
  randomOptions: byId('random-options'), passphraseOptions: byId('passphrase-options'),
  length: byId('length'), lengthRange: byId('length-range'),
  lowercase: byId('lowercase'), uppercase: byId('uppercase'), digits: byId('digits'),
  useSymbols: byId('use-symbols'), symbols: byId('symbols'), avoidAmbiguous: byId('avoid-ambiguous'),
  words: byId('words'), wordsRange: byId('words-range'), separator: byId('separator'),
  capitalize: byId('capitalize'), addNumber: byId('add-number'),
  cost: byId('cost'), costValue: byId('cost-value'), hash: byId('hash'),
  hashSection: byId('hash-section'), hashOutput: byId('hash-output'), hashMeta: byId('hash-meta'),
  copyHash: byId('copy-hash'),
  verifyHash: byId('verify-hash'), useLastHash: byId('use-last-hash'), verify: byId('verify'),
  verifyResult: byId('verify-result'), saveHistory: byId('save-history')
}

const icons = {
  eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M17.9 17.9A10.9 10.9 0 0 1 12 19C5 19 1 12 1 12a18.5 18.5 0 0 1 5.1-5.9M9.9 4.2A10.9 10.9 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.2M1 1l22 22"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z"/>'
}

function setIcon(button, name) {
  button.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>'
}

/* ---------- settings ---------- */
const settingsKey = 'hashsmith.settings'
const settings = {
  theme: 'auto', mode: 'random', length: 12, lowercase: true, uppercase: true, digits: true,
  useSymbols: true, symbols: allSymbols, avoidAmbiguous: false, words: 6, separator: '-',
  capitalize: false, addNumber: false, cost: defaultCost, saveHistory: true, tab: 'options', hidden: false
}

async function loadSettings() {
  try {
    const saved = (await chrome.storage.local.get(settingsKey))[settingsKey]
    if (saved && typeof saved === 'object') {
      for (const key of Object.keys(settings)) if (key in saved && typeof saved[key] === typeof settings[key]) settings[key] = saved[key]
    }
  } catch {
    // Defaults are fine if storage is unavailable.
  }
}

function saveSettings() {
  chrome.storage.local.set({[settingsKey]: settings}).catch(() => {})
}

function showStatus(message) {
  el.status.textContent = message
}

/* ---------- state ---------- */
let revision = 0
let hashing = false
let verifying = false
let lastGenerated = null
let lastHash = ''

function updateStrength() {
  const value = el.password.value
  if (!value) {
    el.bars.dataset.level = '0'
    el.strength.textContent = ''
    return
  }
  const bits = lastGenerated?.value === value ? lastGenerated.bits : estimateBits(value)
  const {level, label} = strengthOf(bits)
  el.bars.dataset.level = String(Math.min(level + 1, 5))
  el.strength.replaceChildren(Object.assign(document.createElement('b'), {textContent: label}), ' · ' + Math.round(bits) + ' bits')
  el.strength.title = 'Estimated entropy. Typed or pasted passwords are scored as if their characters were random.'
}

function syncButtons() {
  const empty = !el.password.value
  el.copyPassword.disabled = empty
  el.hash.disabled = hashing || empty
  el.hashQuick.disabled = hashing || empty
  el.verify.disabled = verifying || empty
  el.useLastHash.disabled = !lastHash
}

function passwordChanged() {
  revision++
  el.hashOutput.value = ''
  el.hashSection.hidden = true
  el.verifyResult.textContent = ''
  el.verifyResult.className = 'result'
  el.password.removeAttribute('aria-invalid')
  showStatus('')
  updateStrength()
  syncButtons()
}

/* ---------- controls <-> settings ---------- */
function applySettings() {
  document.documentElement.dataset.theme = settings.theme
  setIcon(el.theme, {auto: 'auto', light: 'sun', dark: 'moon'}[settings.theme])
  el.theme.title = 'Theme: ' + settings.theme
  el.length.value = el.lengthRange.value = settings.length
  el.lowercase.checked = settings.lowercase
  el.uppercase.checked = settings.uppercase
  el.digits.checked = settings.digits
  el.useSymbols.checked = settings.useSymbols
  el.symbols.value = settings.symbols
  el.symbols.disabled = !settings.useSymbols
  el.avoidAmbiguous.checked = settings.avoidAmbiguous
  el.words.value = el.wordsRange.value = settings.words
  el.separator.value = settings.separator
  el.capitalize.checked = settings.capitalize
  el.addNumber.checked = settings.addNumber
  el.cost.value = settings.cost
  el.costValue.textContent = settings.cost
  el.saveHistory.checked = settings.saveHistory
  setSaveEnabled(settings.saveHistory)
  applyMode()
  applyVisibility()
}

function applyMode() {
  const passphrase = settings.mode === 'passphrase'
  el.modeRandom.setAttribute('aria-pressed', String(!passphrase))
  el.modePassphrase.setAttribute('aria-pressed', String(passphrase))
  el.randomOptions.hidden = passphrase
  el.passphraseOptions.hidden = !passphrase
  el.form.querySelector('.generate').textContent = passphrase ? 'Generate passphrase' : 'Generate password'
}

function applyVisibility() {
  el.password.classList.toggle('masked', settings.hidden)
  setIcon(el.toggleVisibility, settings.hidden ? 'eyeOff' : 'eye')
  el.toggleVisibility.setAttribute('aria-pressed', String(settings.hidden))
  const label = settings.hidden ? 'Show password' : 'Hide password'
  el.toggleVisibility.title = label
  el.toggleVisibility.setAttribute('aria-label', label)
}

function bindCheckbox(input, key) {
  input.addEventListener('change', () => {
    settings[key] = input.checked
    if (key === 'useSymbols') {
      el.symbols.disabled = !input.checked
      el.symbols.removeAttribute('aria-invalid')
    }
    if (key === 'saveHistory') setSaveEnabled(input.checked)
    saveSettings()
  })
}

function bindPair(number, range, key) {
  const update = source => {
    const value = source.valueAsNumber
    if (!Number.isFinite(value)) return
    if (source === range) number.value = value
    else if (value >= Number(range.min) && value <= Number(range.max)) range.value = value
    settings[key] = value
    saveSettings()
  }
  number.addEventListener('input', () => update(number))
  range.addEventListener('input', () => update(range))
}

bindCheckbox(el.lowercase, 'lowercase')
bindCheckbox(el.uppercase, 'uppercase')
bindCheckbox(el.digits, 'digits')
bindCheckbox(el.useSymbols, 'useSymbols')
bindCheckbox(el.avoidAmbiguous, 'avoidAmbiguous')
bindCheckbox(el.capitalize, 'capitalize')
bindCheckbox(el.addNumber, 'addNumber')
bindCheckbox(el.saveHistory, 'saveHistory')
bindPair(el.length, el.lengthRange, 'length')
bindPair(el.words, el.wordsRange, 'words')
el.symbols.addEventListener('input', () => { settings.symbols = el.symbols.value; saveSettings() })
el.separator.addEventListener('change', () => { settings.separator = el.separator.value; saveSettings() })
el.cost.addEventListener('input', () => {
  settings.cost = el.cost.valueAsNumber
  el.costValue.textContent = settings.cost
  saveSettings()
})

el.theme.addEventListener('click', () => {
  const order = ['auto', 'light', 'dark']
  settings.theme = order[(order.indexOf(settings.theme) + 1) % order.length]
  applySettings()
  saveSettings()
})
el.toggleVisibility.addEventListener('click', () => {
  settings.hidden = !settings.hidden
  applyVisibility()
  saveSettings()
})
for (const [button, mode] of [[el.modeRandom, 'random'], [el.modePassphrase, 'passphrase']]) {
  button.addEventListener('click', () => {
    settings.mode = mode
    applyMode()
    saveSettings()
  })
}

/* ---------- tabs ---------- */
const tabs = ['options', 'hash', 'verify', 'history']

function selectTab(name, focus = false) {
  for (const tab of tabs) {
    const selected = tab === name
    const button = byId('tab-' + tab)
    button.setAttribute('aria-selected', String(selected))
    button.tabIndex = selected ? 0 : -1
    byId('panel-' + tab).hidden = !selected
    if (selected && focus) button.focus()
  }
  settings.tab = name
  saveSettings()
}

for (const tab of tabs) {
  byId('tab-' + tab).addEventListener('click', () => selectTab(tab))
  byId('tab-' + tab).addEventListener('keydown', event => {
    const step = {ArrowRight: 1, ArrowLeft: -1}[event.key]
    if (!step) return
    event.preventDefault()
    selectTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], true)
  })
}

/* ---------- generating ---------- */
function createSuggestion() {
  el.length.removeAttribute('aria-invalid')
  el.symbols.removeAttribute('aria-invalid')
  el.words.removeAttribute('aria-invalid')

  try {
    const result = settings.mode === 'passphrase'
      ? generatePassphrase({
        words: el.words.valueAsNumber, separator: el.separator.value,
        capitalize: el.capitalize.checked, addNumber: el.addNumber.checked
      })
      : generatePassword({
        length: el.length.valueAsNumber, lowercase: el.lowercase.checked, uppercase: el.uppercase.checked,
        digits: el.digits.checked, useSymbols: el.useSymbols.checked, symbols: el.symbols.value,
        avoidAmbiguous: el.avoidAmbiguous.checked
      })
    el.password.value = result.value
    lastGenerated = result
    passwordChanged()
    recordHistory('generate', result.value)
  } catch (error) {
    if (settings.mode === 'passphrase') {
      if (!el.words.validity.valid) {
        el.words.setAttribute('aria-invalid', 'true')
        el.words.focus()
      }
    } else if (!el.length.validity.valid) {
      el.length.setAttribute('aria-invalid', 'true')
      el.length.focus()
    } else if (el.useSymbols.checked && (!el.symbols.value || [...el.symbols.value].some(char => !allSymbols.includes(char)))) {
      el.symbols.setAttribute('aria-invalid', 'true')
      el.symbols.focus()
    }
    showStatus(error.message)
  }
}

/* ---------- hashing + verifying ---------- */
async function createHash() {
  if (hashing) return
  const input = el.password.value
  const inputRevision = revision

  el.password.removeAttribute('aria-invalid')
  try {
    validateForHash(input)
  } catch (error) {
    el.password.setAttribute('aria-invalid', 'true')
    showStatus(error.message)
    el.password.focus()
    return
  }

  hashing = true
  syncButtons()
  el.hashOutput.value = ''
  el.hashSection.hidden = true
  el.hash.textContent = 'Hashing…'
  showStatus('')
  const started = performance.now()
  try {
    const result = await globalThis.bcrypt.hash(input, settings.cost)
    if (revision === inputRevision) {
      lastHash = result
      el.hashOutput.value = result
      el.hashMeta.textContent = 'Cost ' + settings.cost + ' · ' + ((performance.now() - started) / 1000).toFixed(1) + ' s · $2b$ format'
      el.hashSection.hidden = false
      showStatus('bcrypt hash created.')
    }
  } catch {
    if (revision === inputRevision) showStatus('Could not create the hash. Try again.')
  } finally {
    hashing = false
    el.hash.textContent = 'Hash with bcrypt'
    syncButtons()
  }
}

async function verifyHash() {
  if (verifying) return
  const input = el.password.value
  const hash = el.verifyHash.value.trim()
  const inputRevision = revision
  const show = (message, kind = '') => {
    el.verifyResult.textContent = message
    el.verifyResult.className = 'result ' + kind
  }

  el.verifyHash.removeAttribute('aria-invalid')
  el.password.removeAttribute('aria-invalid')
  try {
    validateForHash(input)
  } catch (error) {
    el.password.setAttribute('aria-invalid', 'true')
    show(error.message, 'bad')
    return
  }
  if (!bcryptPattern.test(hash)) {
    el.verifyHash.setAttribute('aria-invalid', 'true')
    show('That does not look like a bcrypt hash. It should start with $2b$ and be 60 characters long.', 'bad')
    return
  }

  verifying = true
  syncButtons()
  show('Checking…')
  try {
    const matches = await globalThis.bcrypt.compare(input, hash)
    if (revision === inputRevision) show(matches ? 'Match: the password produces this hash.' : 'No match: this password does not produce that hash.', matches ? 'ok' : 'bad')
  } catch {
    if (revision === inputRevision) show('Could not check the hash. Try again.', 'bad')
  } finally {
    verifying = false
    syncButtons()
  }
}

/* ---------- clipboard ---------- */
async function copyText(text, label, field, trigger) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    showStatus(label + ' copied.')
    if (trigger) flash(trigger)
    if (label === 'Password') await recordHistory('copy', text)
  } catch {
    if (field) {
      field.focus()
      field.select()
      showStatus('Press Ctrl+C to copy the selected text.')
    } else {
      showStatus('Could not copy. Reveal and select the saved password to copy it.')
    }
  }
}

function flash(button) {
  const original = button.dataset.label ?? button.textContent
  button.dataset.label = original
  button.textContent = 'Copied ✓'
  clearTimeout(Number(button.dataset.timer))
  button.dataset.timer = String(setTimeout(() => { button.textContent = original }, 1200))
}

/* ---------- events ---------- */
el.form.addEventListener('submit', event => {
  event.preventDefault()
  createSuggestion()
})
el.regenerate.addEventListener('click', createSuggestion)
el.password.addEventListener('input', () => {
  lastGenerated = null
  passwordChanged()
})
el.password.addEventListener('copy', event => {
  if (event.isTrusted && el.password.value && el.password.selectionStart === 0 && el.password.selectionEnd === el.password.value.length) {
    recordHistory('copy', el.password.value)
  }
})
el.hash.addEventListener('click', createHash)
el.hashQuick.addEventListener('click', () => {
  selectTab('hash')
  createHash()
})
el.verify.addEventListener('click', verifyHash)
el.useLastHash.addEventListener('click', () => {
  el.verifyHash.value = lastHash
  el.verifyHash.removeAttribute('aria-invalid')
})
el.copyPassword.addEventListener('click', () => copyText(el.password.value, 'Password', el.password, el.copyPassword))
el.copyHash.addEventListener('click', () => copyText(el.hashOutput.value, 'Hash', el.hashOutput, el.copyHash))

initializeHistory(value => copyText(value, 'Password'))
setIcon(el.regenerate, 'refresh')
setIcon(el.toggleVisibility, 'eye')
setIcon(el.theme, 'auto')

await loadSettings()
applySettings()
selectTab(tabs.includes(settings.tab) ? settings.tab : 'options')
syncButtons()
createSuggestion()
