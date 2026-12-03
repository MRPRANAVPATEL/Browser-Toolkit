import {allSymbols, bcryptCost, generatePassword, validateForHash} from './password.js'
import {initializeHistory, recordHistory} from './popup-history.js'

const byId = id => document.getElementById(id)
const form = byId('options')
const password = byId('password')
const length = byId('length')
const uppercase = byId('uppercase')
const useSymbols = byId('use-symbols')
const symbols = byId('symbols')
const hashButton = byId('hash')
const hashSection = byId('hash-section')
const hashOutput = byId('hash-output')
const copyPassword = byId('copy-password')
const status = byId('status')

let revision = 0
let hashing = false

function showStatus(message) {
  status.textContent = message
}

function syncButtons() {
  copyPassword.disabled = !password.value
  hashButton.disabled = hashing || !password.value
}

function passwordChanged() {
  revision++
  hashOutput.value = ''
  hashSection.hidden = true
  password.removeAttribute('aria-invalid')
  showStatus('')
  syncButtons()
}

function createSuggestion() {
  length.removeAttribute('aria-invalid')
  symbols.removeAttribute('aria-invalid')

  const count = length.valueAsNumber
  try {
    password.value = generatePassword({
      length: count,
      useUppercase: uppercase.checked,
      useSymbols: useSymbols.checked,
      symbols: symbols.value
    })
    passwordChanged()
    recordHistory('generate', password.value)
  } catch (error) {
    if (!length.validity.valid) {
      length.setAttribute('aria-invalid', 'true')
      length.focus()
    } else if (useSymbols.checked && (!symbols.value || [...symbols.value].some(char => !allSymbols.includes(char)))) {
      symbols.setAttribute('aria-invalid', 'true')
      symbols.focus()
    }
    showStatus(error.message)
  }
}

async function createHash() {
  if (hashing) return
  const input = password.value
  const inputRevision = revision

  password.removeAttribute('aria-invalid')
  try {
    validateForHash(input)
  } catch (error) {
    password.setAttribute('aria-invalid', 'true')
    showStatus(error.message)
    password.focus()
    return
  }

  hashing = true
  syncButtons()
  hashOutput.value = ''
  hashSection.hidden = true
  hashButton.textContent = 'Hashing…'
  showStatus('')
  try {
    const result = await globalThis.bcrypt.hash(input, bcryptCost)
    if (revision === inputRevision) {
      hashOutput.value = result
      hashSection.hidden = false
      showStatus('bcrypt hash created.')
    }
  } catch {
    if (revision === inputRevision) showStatus('Could not create the hash. Try again.')
  } finally {
    hashing = false
    hashButton.textContent = 'Hash with bcrypt'
    syncButtons()
  }
}

async function copyText(text, label, field) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    showStatus(label + ' copied.')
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

form.addEventListener('submit', event => {
  event.preventDefault()
  createSuggestion()
})
password.addEventListener('input', passwordChanged)
password.addEventListener('copy', event => {
  if (event.isTrusted && password.value && password.selectionStart === 0 && password.selectionEnd === password.value.length) {
    recordHistory('copy', password.value)
  }
})
useSymbols.addEventListener('change', () => {
  symbols.disabled = !useSymbols.checked
  symbols.removeAttribute('aria-invalid')
})
hashButton.addEventListener('click', createHash)
copyPassword.addEventListener('click', () => copyText(password.value, 'Password', password))
byId('copy-hash').addEventListener('click', () => copyText(hashOutput.value, 'Hash', hashOutput))

initializeHistory(value => copyText(value, 'Password'))

symbols.value = allSymbols
syncButtons()
createSuggestion()
