import {words as wordList} from './wordlist.js'

export const minLength = 10
export const maxLength = 72
export const minWords = 3
export const maxWords = 10
export const defaultCost = 12
export const minCost = 8
export const maxCost = 14

const lowerSet = 'abcdefghijklmnopqrstuvwxyz'
const upperSet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const digitSet = '0123456789'
export const ambiguous = 'il1Lo0O'
export const separators = ['-', ' ', '.', '_', ',', '']

export const allSymbols = Array.from({length: 94}, (_, index) => String.fromCharCode(index + 33))
  .filter(char => !/[a-z0-9]/i.test(char)).join('')

function randomIndex(size) {
  // Reject values above the largest evenly divisible range to avoid modulo bias.
  const range = 2 ** 32
  const limit = range - (range % size)
  const value = new Uint32Array(1)
  do {
    crypto.getRandomValues(value)
  } while (value[0] >= limit)
  return value[0] % size
}

export function generatePassword({length, lowercase = true, uppercase, digits = true, useSymbols, symbols, avoidAmbiguous}) {
  if (!Number.isInteger(length) || length < minLength || length > maxLength) {
    throw new Error('Choose a whole number from 10 to 72.')
  }

  const strip = set => avoidAmbiguous ? [...set].filter(char => !ambiguous.includes(char)).join('') : set
  const groups = []
  if (lowercase) groups.push(strip(lowerSet))
  if (uppercase) groups.push(strip(upperSet))
  if (digits) groups.push(strip(digitSet))
  if (useSymbols) {
    const allowed = [...new Set(symbols)]
    if (!allowed.length || allowed.some(char => !allSymbols.includes(char))) {
      throw new Error('Enter at least one punctuation mark and remove any spaces, letters, or numbers.')
    }
    groups.push(allowed.join(''))
  }
  if (!groups.length) throw new Error('Choose at least one type of character.')

  const alphabet = [...new Set(groups.join(''))].join('')
  let candidate
  // Draw uniformly from the full alphabet and reject candidates that miss a required group.
  do {
    candidate = ''
    for (let i = 0; i < length; i++) candidate += alphabet[randomIndex(alphabet.length)]
  } while (!groups.every(group => [...candidate].some(char => group.includes(char))))
  return {value: candidate, bits: length * Math.log2(alphabet.length)}
}

export function generatePassphrase({words: count, separator, capitalize, addNumber}) {
  if (!Number.isInteger(count) || count < minWords || count > maxWords) {
    throw new Error('Choose from ' + minWords + ' to ' + maxWords + ' words.')
  }
  if (!separators.includes(separator)) throw new Error('Choose a separator from the list.')

  const chosen = Array.from({length: count}, () => wordList[randomIndex(wordList.length)])
  const parts = capitalize ? chosen.map(word => word[0].toUpperCase() + word.slice(1)) : chosen
  let bits = count * Math.log2(wordList.length)
  if (addNumber) {
    parts[randomIndex(count)] += randomIndex(10)
    bits += Math.log2(10 * count)
  }
  return {value: parts.join(separator), bits}
}

const common = ['password', 'passw0rd', '123456', 'qwerty', 'letmein', 'welcome', 'admin', 'iloveyou', 'abc123', 'monkey', 'dragon']

export function estimateBits(password) {
  if (!password) return 0
  let pool = 0
  if (/[a-z]/.test(password)) pool += 26
  if (/[A-Z]/.test(password)) pool += 26
  if (/\d/.test(password)) pool += 10
  if (/[!-/:-@[-`{-~]/.test(password)) pool += 32
  if (/\s/.test(password)) pool += 1
  if (/[^\x00-\x7f]/.test(password)) pool += 100
  const chars = [...password]
  const unique = new Set(chars).size
  let bits = chars.length * Math.log2(Math.max(pool, 2)) * (0.2 + 0.8 * (unique / chars.length))
  if (common.some(word => password.toLowerCase().includes(word))) bits = Math.min(bits, 24)
  return bits
}

export function strengthOf(bits) {
  const levels = [
    [28, 'Very weak'], [40, 'Weak'], [60, 'Fair'], [80, 'Good'], [100, 'Strong'], [Infinity, 'Excellent']
  ]
  const index = levels.findIndex(([limit]) => bits < limit)
  return {level: index, label: levels[index][1]}
}

export function validateForHash(password) {
  if (!password.length) throw new Error('Enter or generate a password first.')
  if (!password.isWellFormed() || password.includes('\0')) {
    throw new Error('Remove invalid characters from the password.')
  }
  if (new TextEncoder().encode(password).length > maxLength) {
    throw new Error('bcrypt accepts up to 72 UTF-8 bytes. Shorten this password.')
  }
}

export const bcryptPattern = /^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/
