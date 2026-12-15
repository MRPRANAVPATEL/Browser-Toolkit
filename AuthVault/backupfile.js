// AuthVault - reads whatever a person picks as a "backup" file: .json or .txt, from AuthVault itself,
// the earlier Totem / Authenticator Vault builds, or another authenticator that exports plain text.
// Pure functions, no extension APIs.
import { parseOtpauth, parseMigration, splitLabel } from './totp.js';
import { readEnvelope } from './vault.js';

const ALGO = { SHA1: 'SHA-1', 'SHA-1': 'SHA-1', SHA256: 'SHA-256', 'SHA-256': 'SHA-256', SHA512: 'SHA-512', 'SHA-512': 'SHA-512' };
/** A Base32 setup key, optionally written in groups of four. Plain lowercase/mixed-case words are not keys. */
function cleanKey(text) {
  const compact = /^([A-Za-z2-7]{4}[\s-]){3,}[A-Za-z2-7]{1,4}$/.test(text) ? text.replace(/[\s-]/g, '') : text;
  if (!/^[A-Za-z2-7]{16,}$/.test(compact)) return null;
  if (!/[2-7]/.test(compact) && !/^[A-Z]+$/.test(compact)) return null;
  return compact;
}

/** Account fields from one JSON object, whatever the exporting app called them. Returns null when it holds no secret. */
function fromObject(item) {
  if (!item || typeof item !== 'object') return null;
  for (const field of ['uri', 'url', 'otpauth']) {
    if (typeof item[field] === 'string' && /^otpauth:/i.test(item[field].trim())) return parseOtpauth(item[field]);
  }
  const info = item.info || item.otp || item.params || {};
  const secret = [item.secret, info.secret, item.key, item.seed].find(v => typeof v === 'string' && v.trim());
  if (!secret) return null;
  const type = String(item.type ?? info.type ?? item.otpType ?? 'totp').toLowerCase();
  if (type === 'hotp') throw new Error('Counter-based (HOTP) accounts are not supported.');
  const pick = (...names) => [item, info].flatMap(o => names.map(n => o[n])).find(v => v !== undefined && v !== null && v !== '');
  const algoRaw = String(pick('algorithm', 'algo', 'hash') ?? 'SHA1').toUpperCase();
  const algorithm = ALGO[algoRaw];
  if (!algorithm) throw new Error('Unsupported algorithm.');
  const account = pick('account', 'username');
  const issuerRaw = String(pick('issuer', 'service', 'serviceName') ?? '');
  let issuer, label;
  if (account !== undefined) { issuer = issuerRaw || String(pick('name') ?? ''); label = String(account); }
  else ({ issuer, label } = splitLabel(String(pick('name', 'label') ?? ''), issuerRaw));
  return {
    issuer, label, secret, algorithm,
    digits: Number(pick('digits') ?? 6),
    period: Number(pick('period', 'interval', 'step') ?? 30)
  };
}

function listFromJson(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const path of [['accounts'], ['entries'], ['services'], ['db', 'entries'], ['items'], ['data'], ['tokens']]) {
    let node = value;
    for (const key of path) node = node?.[key];
    if (Array.isArray(node)) return node;
  }
  return [];
}

/** otpauth:// and otpauth-migration:// links anywhere in text, one or many per line. */
function linksFromText(text) {
  const found = [];
  let skipped = 0, batch = null;
  for (const link of text.match(/otpauth(?:-migration)?:\/\/[^\s"'<>,]+/gi) || []) {
    try {
      if (/^otpauth-migration:/i.test(link)) {
        const result = parseMigration(link);
        found.push(...result.accounts);
        skipped += result.skipped;
        batch = result;
      } else found.push(parseOtpauth(link));
    } catch { skipped++; }
  }
  return { accounts: found, skipped, batch };
}

/** Lines such as `GitHub: JBSWY3DPEHPK3PXP`, `GitHub,alice@x.com,JBSWY3DPEHPK3PXP` or a bare key. */
function keysFromLines(text) {
  const found = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s*[,;\t|]\s*|:\s+|\s+-\s+/).map(p => p.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    const keyAt = parts.findIndex(p => cleanKey(p));
    if (keyAt < 0) { skipped++; continue; }
    const secret = cleanKey(parts[keyAt]);
    const names = parts.filter((_, i) => i !== keyAt);
    const [first = '', second = ''] = names;
    found.push({ issuer: second ? first : '', label: second || first || 'Imported', secret, algorithm: 'SHA-1', digits: 6, period: 30 });
  }
  return { accounts: found, skipped };
}

/**
 * Returns { kind: 'envelope', value }                  an encrypted vault backup (needs its password), or
 *         { kind: 'accounts', accounts, skipped, batchIndex, batchSize }   plain accounts to choose from.
 * Throws an Error when the text is neither.
 */
export function parseBackupText(input) {
  const text = String(input ?? '').replace(/^﻿/, '').trim();
  if (!text) throw new Error('That file is empty.');
  if (text[0] === '{' || text[0] === '[') {
    let value = null;
    try { value = JSON.parse(text); } catch { /* maybe text that merely starts with a bracket */ }
    if (value !== null) {
      if (!Array.isArray(value)) { try { readEnvelope(value); return { kind: 'envelope', value }; } catch { /* not ours */ } }
      const accounts = [];
      let skipped = 0;
      for (const item of listFromJson(value)) {
        try { const account = fromObject(item); if (account) accounts.push(account); else skipped++; } catch { skipped++; }
      }
      if (accounts.length) return { kind: 'accounts', accounts, skipped, batchIndex: 0, batchSize: 1 };
      const nested = linksFromText(text);
      if (nested.accounts.length) return { kind: 'accounts', ...nested, batchIndex: nested.batch?.batchIndex ?? 0, batchSize: nested.batch?.batchSize ?? 1 };
      throw new Error('No authenticator accounts were found in that file.');
    }
  }
  const links = linksFromText(text);
  if (links.accounts.length) {
    return { kind: 'accounts', accounts: links.accounts, skipped: links.skipped, batchIndex: links.batch?.batchIndex ?? 0, batchSize: links.batch?.batchSize ?? 1 };
  }
  const keys = keysFromLines(text);
  if (keys.accounts.length) return { kind: 'accounts', accounts: keys.accounts, skipped: keys.skipped, batchIndex: 0, batchSize: 1 };
  throw new Error('No authenticator accounts were found in that file.');
}
