// AuthVault - encrypted vault: PBKDF2-SHA256 -> AES-256-GCM. Pure Web Crypto, no extension APIs.
import { cleanAccount } from './totp.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const KDF_ITERATIONS = 600000;
export const MAX_ACCOUNTS = 500;
// Format labels. v2 is kept byte-for-byte identical to the earlier build of this extension (then named "Totem"),
// so backups move freely between the two. v1 is the "Authenticator Vault" format from the original ChatGPT script.
const AAD = { 2: encoder.encode('Totem vault v2'), 1: encoder.encode('Authenticator Vault v1') };

export const random = size => crypto.getRandomValues(new Uint8Array(size));

export function toB64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export const fromB64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

/** Validate the outer JSON of a stored vault or backup file. */
export function readEnvelope(value) {
  const bad = () => { throw new Error('This backup or stored vault is invalid.'); };
  if (!value || typeof value !== 'object' || (value.version !== 1 && value.version !== 2)) bad();
  for (const field of ['salt', 'iv', 'ciphertext']) if (typeof value[field] !== 'string') bad();
  const iter = value.version === 1 ? 600000 : value.iter;
  if (!Number.isInteger(iter) || iter < 200000 || iter > 3000000) bad();
  if (value.salt.length !== 24 || value.iv.length !== 16 || value.ciphertext.length > 2_000_000) bad();
  let salt, iv, data;
  try { [salt, iv, data] = [fromB64(value.salt), fromB64(value.iv), fromB64(value.ciphertext)]; }
  catch { bad(); }
  if (salt.length !== 16 || iv.length !== 12 || data.length < 16) bad();
  return { version: value.version, iter, salt, iv, data };
}

export async function deriveBits(password, salt, iterations = KDF_ITERATIONS) {
  const input = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations, salt }, input, 256);
  return new Uint8Array(bits);
}

export const importKey = bits => crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(accounts, key, salt, iter = KDF_ITERATIONS) {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: AAD[2] }, key, encoder.encode(JSON.stringify(accounts)));
  return { version: 2, kdf: 'PBKDF2-SHA256', iter, salt: toB64(salt), iv: toB64(iv), ciphertext: toB64(new Uint8Array(data)) };
}

/** Decrypt an envelope with an already-derived key. A wrong key throws a DOMException named OperationError. */
export async function unseal(envelope, key) {
  const parsed = readEnvelope(envelope);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: parsed.iv, additionalData: AAD[parsed.version] }, key, parsed.data);
  const decoded = JSON.parse(decoder.decode(plain));
  if (!Array.isArray(decoded) || decoded.length > MAX_ACCOUNTS) throw new Error('Invalid vault data.');
  return decoded.map(cleanAccount);
}

/** Derive a key from the password and decrypt. Throws Error('Wrong password.') when the password is wrong. */
export async function openEnvelope(envelope, password) {
  const { salt, iter } = readEnvelope(envelope);
  const bits = await deriveBits(password, salt, iter);
  const key = await importKey(bits);
  try {
    const accounts = await unseal(envelope, key);
    return { key, bits, salt, iter, accounts };
  } catch (error) {
    if (error && error.name === 'OperationError') throw new Error('Wrong password.');
    throw error;
  }
}

export function passwordScore(password) {
  if (password.length < 12) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(password)).length;
  return (password.length >= 12) + (password.length >= 16) + (password.length >= 24) + (classes >= 3);
}
