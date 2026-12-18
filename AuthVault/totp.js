// AuthVault - one-time-password maths and account helpers (no browser APIs except Web Crypto).

import { siteHostname } from './site.js';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-512'];
export const DIGIT_CHOICES = [6, 7, 8];
export const COLOR_COUNT = 10;

/* ---------- Base32 ---------- */

export function normalizeSecret(text) {
  return String(text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
}

export function decodeBase32(text) {
  const key = normalizeSecret(text);
  if (!/^[A-Z2-7]{8,256}$/.test(key) || ![0, 2, 4, 5, 7].includes(key.length % 8)) {
    throw new Error('Enter a valid Base32 setup key (letters A-Z and digits 2-7).');
  }
  const out = [];
  let bits = 0, buffer = 0;
  for (const char of key) {
    buffer = (buffer << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 255);
      buffer &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

export function encodeBase32(bytes) {
  let out = '', bits = 0, buffer = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/* ---------- Codes ---------- */

const keyCache = new Map();

function hmacKey(account) {
  const id = account.algorithm + ':' + account.secret;
  let pending = keyCache.get(id);
  if (!pending) {
    pending = crypto.subtle.importKey('raw', decodeBase32(account.secret),
      { name: 'HMAC', hash: account.algorithm }, false, ['sign']);
    keyCache.set(id, pending);
    pending.catch(() => keyCache.delete(id));
  }
  return pending;
}

export function clearKeyCache() { keyCache.clear(); }

/** RFC 6238 time-based one-time password for `account` at `seconds` (unix time). */
export async function generateCode(account, seconds = Math.floor(Date.now() / 1000)) {
  const key = await hmacKey(account);
  const counter = new ArrayBuffer(8);
  new DataView(counter).setBigUint64(0, BigInt(Math.floor(seconds / account.period)));
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const offset = digest[digest.length - 1] & 15;
  const n = new DataView(digest.buffer, digest.byteOffset, digest.byteLength).getUint32(offset) & 0x7fffffff;
  return String(n % (10 ** account.digits)).padStart(account.digits, '0');
}

export function formatCode(code, group = true) {
  if (!group || code.length < 4) return code;
  const half = Math.ceil(code.length / 2);
  return code.slice(0, half) + ' ' + code.slice(half);
}

/* ---------- Accounts ---------- */

export const displayName = account => account.issuer || account.label;

/** Validate and normalise an account object. Throws a user-readable Error. */
export function cleanAccount(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('This authenticator setup is invalid.');
  const issuer = String(raw.issuer ?? '').trim();
  const label = String(raw.label ?? '').trim();
  if (!issuer && !label) throw new Error('Add a name for this account.');
  if (issuer.length > 100 || label.length > 150) throw new Error('That name is too long.');
  const secret = normalizeSecret(raw.secret);
  decodeBase32(secret);
  const algorithm = raw.algorithm ?? 'SHA-1';
  const digits = raw.digits ?? 6;
  const period = raw.period ?? 30;
  if (!ALGORITHMS.includes(algorithm) || !DIGIT_CHOICES.includes(digits) ||
      !Number.isInteger(period) || period < 1 || period > 300) {
    throw new Error('This authenticator setup has unsupported settings.');
  }
  const color = Number.isInteger(raw.color) && raw.color >= 0 && raw.color < COLOR_COUNT ? raw.color : null;
  const site = siteHostname(raw.site);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
    issuer, label, secret, algorithm, digits, period, color,
    ...(site ? { site } : {}),
    pinned: raw.pinned === true,
    created: Number.isFinite(raw.created) ? raw.created : Date.now()
  };
}

export function sameAccount(a, b) {
  return a.secret === b.secret && a.issuer === b.issuer && a.label === b.label;
}

/* ---------- otpauth:// links ---------- */

const ALGO_BY_NAME = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };
const NAME_BY_ALGO = { 'SHA-1': 'SHA1', 'SHA-256': 'SHA256', 'SHA-512': 'SHA512' };

export function splitLabel(text, issuer = '') {
  let label = String(text ?? '').trim();
  let service = String(issuer ?? '').trim();
  const colon = label.indexOf(':');
  if (colon >= 0) {
    const prefix = label.slice(0, colon).trim();
    label = label.slice(colon + 1).trim();
    if (!service) service = prefix;
  }
  return { issuer: service, label };
}

/** Parse an otpauth://totp/... link into account fields (not yet validated). */
export function parseOtpauth(text) {
  let uri;
  try { uri = new URL(String(text).trim()); }
  catch { throw new Error('That is not a valid otpauth:// link.'); }
  if (uri.protocol !== 'otpauth:') throw new Error('That is not a valid otpauth:// link.');
  const type = uri.hostname.toLowerCase();
  if (type === 'hotp') throw new Error('Counter-based (HOTP) accounts are not supported. Choose the time-based option when setting up.');
  if (type !== 'totp') throw new Error('Use a time-based authenticator setup.');
  let path = uri.pathname.replace(/^\//, '');
  try { path = decodeURIComponent(path); } catch { /* keep raw */ }
  const query = uri.searchParams;
  const { issuer, label } = splitLabel(path, query.get('issuer') || '');
  const mode = (query.get('algorithm') || 'SHA1').toUpperCase().replace('-', '');
  const algorithm = ALGO_BY_NAME[mode];
  if (!algorithm) throw new Error('This account uses an unsupported algorithm.');
  return {
    issuer, label,
    secret: query.get('secret') || '',
    algorithm,
    digits: Number(query.get('digits') || '6'),
    period: Number(query.get('period') || '30')
  };
}

export function otpauthUri(account) {
  const name = account.issuer && account.label
    ? encodeURIComponent(account.issuer) + ':' + encodeURIComponent(account.label)
    : encodeURIComponent(account.label || account.issuer);
  const query = new URLSearchParams({ secret: account.secret });
  if (account.issuer) query.set('issuer', account.issuer);
  query.set('algorithm', NAME_BY_ALGO[account.algorithm]);
  query.set('digits', String(account.digits));
  query.set('period', String(account.period));
  return `otpauth://totp/${name}?${query}`;
}

/* ---------- Google Authenticator "export accounts" (otpauth-migration://) ---------- */

function readVarint(buf, pos) {
  let result = 0, factor = 1;
  for (let i = 0; i < 10; i++) {
    if (pos >= buf.length) throw new Error('truncated');
    const byte = buf[pos++];
    result += (byte & 0x7f) * factor;
    if (!(byte & 0x80)) return [result, pos];
    factor *= 128;
  }
  throw new Error('bad varint');
}

function* readFields(buf) {
  let pos = 0;
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos);
    const num = Math.floor(tag / 8), wire = tag % 8;
    if (wire === 0) {
      let value;
      [value, pos] = readVarint(buf, pos);
      yield { num, value };
    } else if (wire === 2) {
      let length;
      [length, pos] = readVarint(buf, pos);
      if (pos + length > buf.length) throw new Error('truncated');
      yield { num, bytes: buf.subarray(pos, pos + length) };
      pos += length;
    } else if (wire === 1) { pos += 8; }
    else if (wire === 5) { pos += 4; }
    else throw new Error('bad wire type');
  }
}

/**
 * Parse an otpauth-migration://offline?data=... link.
 * Returns { accounts, skipped, batchIndex, batchSize }.
 */
export function parseMigration(text) {
  const fail = () => { throw new Error('That is not a valid Google Authenticator export link.'); };
  let uri;
  try { uri = new URL(String(text).trim()); } catch { fail(); }
  if (uri.protocol !== 'otpauth-migration:') fail();
  const data = (uri.searchParams.get('data') || '').replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
  if (!data) fail();
  let bytes;
  try {
    const padded = data + '='.repeat((4 - data.length % 4) % 4);
    bytes = Uint8Array.from(atob(padded), c => c.charCodeAt(0));
  } catch { fail(); }
  const accounts = [];
  let skipped = 0, batchSize = 1, batchIndex = 0;
  const decoder = new TextDecoder();
  try {
    for (const field of readFields(bytes)) {
      if (field.num === 3 && field.value !== undefined) batchSize = field.value;
      else if (field.num === 4 && field.value !== undefined) batchIndex = field.value;
      else if (field.num === 1 && field.bytes) {
        const p = { secret: null, name: '', issuer: '', algorithm: 1, digits: 1, type: 2 };
        for (const f of readFields(field.bytes)) {
          if (f.num === 1) p.secret = f.bytes;
          else if (f.num === 2) p.name = decoder.decode(f.bytes);
          else if (f.num === 3) p.issuer = decoder.decode(f.bytes);
          else if (f.num === 4) p.algorithm = f.value;
          else if (f.num === 5) p.digits = f.value;
          else if (f.num === 6) p.type = f.value;
        }
        const algorithm = { 0: 'SHA-1', 1: 'SHA-1', 2: 'SHA-256', 3: 'SHA-512' }[p.algorithm];
        const digits = { 0: 6, 1: 6, 2: 8 }[p.digits];
        // type 1 = HOTP, 2 = TOTP (0 = unspecified, treated as TOTP). Algorithm 4 = MD5 (unsupported).
        if (!p.secret || p.type === 1 || !algorithm || !digits) { skipped++; continue; }
        const { issuer, label } = splitLabel(p.name, p.issuer);
        accounts.push({ issuer, label, secret: encodeBase32(p.secret), algorithm, digits, period: 30 });
      }
    }
  } catch { fail(); }
  return { accounts, skipped, batchIndex, batchSize };
}

/** Anything a person might paste or scan: a Base32 key, an otpauth link, or a Google export link. */
export function classifySource(text) {
  const value = String(text ?? '').trim();
  if (/^otpauth-migration:/i.test(value)) return 'migration';
  if (/^otpauth:/i.test(value)) return 'otpauth';
  return 'key';
}

