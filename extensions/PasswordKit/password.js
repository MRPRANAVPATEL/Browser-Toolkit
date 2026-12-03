export const minLength = 10
export const maxLength = 72
export const bcryptCost = 12

const lowercase = 'abcdefghijklmnopqrstuvwxyz'
const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const digits = '0123456789'

export const allSymbols = Array.from({length: 94}, (_, index) => String.fromCharCode(index + 33))
  .filter(char => !/[a-z0-9]/i.test(char)).join('')

function randomIndex(size) {
  // Reject values above the largest evenly divisible range to avoid modulo bias.
  const limit = 256 - (256 % size)
  const byte = new Uint8Array(1)
  do {
    crypto.getRandomValues(byte)
  } while (byte[0] >= limit)
  return byte[0] % size
}

export function generatePassword({length, useUppercase, useSymbols, symbols}) {
  if (!Number.isInteger(length) || length < minLength || length > maxLength) {
    throw new Error('Choose a whole number from 10 to 72.')
  }

  const groups = [lowercase, digits]
  if (useUppercase) groups.push(uppercase)
  if (useSymbols) {
    const allowed = [...new Set(symbols)]
    if (!allowed.length || allowed.some(char => !allSymbols.includes(char))) {
      throw new Error('Enter at least one punctuation mark and remove any spaces, letters, or numbers.')
    }
    groups.push(allowed.join(''))
  }

  const alphabet = groups.join('')
  let candidate
  // Draw uniformly from the full alphabet and reject candidates that miss a required group.
  do {
    candidate = ''
    for (let i = 0; i < length; i++) candidate += alphabet[randomIndex(alphabet.length)]
  } while (!groups.every(group => [...candidate].some(char => group.includes(char))))
  return candidate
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
