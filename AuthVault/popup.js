import {
  clearKeyCache, cleanAccount, classifySource, displayName, formatCode, generateCode,
  otpauthUri, parseMigration, parseOtpauth, sameAccount
} from './totp.js';
import {
  KDF_ITERATIONS, MAX_ACCOUNTS, deriveBits, fromB64, importKey, openEnvelope, passwordScore,
  random, readEnvelope, seal, toB64, unseal
} from './vault.js';
import { dataUrlToBlob, decodeBlob } from './qr.js';
import { fillOtp } from './fill.js';
import { parseBackupText } from './backupfile.js';
import { accountsBySite, siteHostname } from './site.js';

/* ================= helpers ================= */

const $ = id => document.getElementById(id);
const local = chrome.storage.local;
const sessionStore = chrome.storage.session;
const ALARM = 'authvault-autolock';
const IS_TAB = new URLSearchParams(location.search).get('view') === 'tab';
const SVG_NS = 'http://www.w3.org/2000/svg';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

if (IS_TAB) {
  document.documentElement.classList.add('tabview');
  document.body.classList.add('tabview');
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter(child => child != null && child !== false));
  return node;
}

function icon(name, className) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  if (className) svg.setAttribute('class', className);
  return svg;
}

function iconButton(name, label, onClick, extra = '') {
  return h('button', { type: 'button', class: ('icon-btn ' + extra).trim(), title: label, 'aria-label': label, onclick: onClick }, icon(name));
}

let toastTimer;
function toast(text, isError = false) {
  const node = $('toast');
  node.textContent = text;
  node.className = 'toast' + (isError ? ' error' : '');
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, isError ? 3600 : 1900);
}

function setMsg(id, text = '', ok = false) {
  const node = $(id);
  node.textContent = text;
  node.classList.toggle('ok', ok && Boolean(text));
}

const initialOf = account => (displayName(account).match(/[\p{L}\p{N}]/u) || ['?'])[0];

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const today = () => new Date().toISOString().slice(0, 10);

/* ================= settings ================= */

const LOCK_CHOICES = [0, 1, 5, 15, 60, -1];
const DEFAULTS = {
  sort: 'name', lockMinutes: 15, group: true, hide: false, lastBackup: 0, bannerDismissed: false,
  askRemove: true, askExport: true   // ask for the master password before deleting / exporting
};
let settings = { ...DEFAULTS };

function sanitizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    sort: s.sort === 'custom' ? 'custom' : 'name',
    lockMinutes: LOCK_CHOICES.includes(s.lockMinutes) ? s.lockMinutes : DEFAULTS.lockMinutes,
    group: typeof s.group === 'boolean' ? s.group : DEFAULTS.group,
    hide: s.hide === true,
    lastBackup: Number.isFinite(s.lastBackup) ? s.lastBackup : 0,
    bannerDismissed: s.bannerDismissed === true,
    askRemove: s.askRemove !== false,
    askExport: s.askExport !== false
  };
}

async function loadSettings() {
  // 'totem.settings' is read once so upgrading over the earlier build keeps your preferences.
  const stored = await local.get(['authvault.settings', 'totem.settings']);
  settings = sanitizeSettings(stored['authvault.settings'] || stored['totem.settings']);
}

async function saveSettings(patch) {
  settings = sanitizeSettings({ ...settings, ...patch });
  await local.set({ 'authvault.settings': settings });
}

/* ================= state ================= */

let vaultEnv = null;        // encrypted vault as stored
let pendingBackup = null;   // backup file chosen on the unlock screen
let session = null;         // { key, bits, salt, iter, accounts } while unlocked
let rows = [];
let query = '';
let pageTab = null;         // regular web page tab that was active when the popup opened
let editingId = null;
let importItems = [];
let deviceMode = false;     // true = unlock without a password (key kept on this device)

const readVault = async () => (await local.get('vault')).vault;
const VIEWS = ['gate', 'list', 'add', 'edit', 'settings', 'arrange'];
let currentView = 'gate';

function show(name) {
  currentView = name;
  for (const view of VIEWS) $('v-' + view).hidden = view !== name;
  $('top-actions').hidden = name !== 'list';
  $('btn-lock').hidden = deviceMode;
  for (const scroller of document.querySelectorAll('.scroll')) scroller.scrollTop = 0;
}

/* ================= session / auto-lock ================= */

async function persistSession() {
  if (!session || deviceMode) return;
  const minutes = settings.lockMinutes;
  if (minutes === 0) {
    await sessionStore.remove('unlock');
    await chrome.alarms.clear(ALARM);
    return;
  }
  const exp = minutes > 0 ? Date.now() + minutes * 60000 : null;
  await sessionStore.set({ unlock: { bits: toB64(session.bits), salt: toB64(session.salt), exp } });
  // Relative delay, so a changed system clock can't make the alarm fire early or never.
  if (exp) await chrome.alarms.create(ALARM, { delayInMinutes: minutes });
  else await chrome.alarms.clear(ALARM);
}

let lastTouch = 0;
function touch() {
  if (!session || deviceMode || settings.lockMinutes <= 0 || Date.now() - lastTouch < 5000) return;
  lastTouch = Date.now();
  persistSession().catch(() => {});
}

async function restoreSession(vault) {
  const { deviceKey } = await local.get('deviceKey');
  if (deviceKey) {
    try {
      if (deviceKey.salt !== vault.salt) throw new Error('stale');
      const bits = fromB64(deviceKey.bits);
      const key = await importKey(bits);
      const { salt, iter } = readEnvelope(vault);
      const accounts = await unseal(vault, key);
      deviceMode = true;
      return { key, bits, salt, iter, accounts };
    } catch { await local.remove('deviceKey'); deviceMode = false; }
  }
  const { unlock } = await sessionStore.get('unlock');
  if (!unlock) return null;
  const drop = async () => { await sessionStore.remove('unlock'); return null; };
  if (unlock.exp && unlock.exp < Date.now()) return drop();
  if (unlock.salt !== vault.salt) return drop();
  if (settings.lockMinutes === 0 && !unlock.once) return drop();
  try {
    const bits = fromB64(unlock.bits);
    const key = await importKey(bits);
    const { salt, iter } = readEnvelope(vault);
    const accounts = await unseal(vault, key);
    if (unlock.once) { await sessionStore.remove('unlock'); await chrome.alarms.clear(ALARM); }
    return { key, bits, salt, iter, accounts };
  } catch { return drop(); }
}

let idleTimer;
function resetIdle() {
  clearTimeout(idleTimer);
  if (!session || deviceMode) return;
  const m = settings.lockMinutes;
  const minutes = m > 0 ? m : m === 0 ? 5 : 0;
  if (minutes) idleTimer = setTimeout(() => lockNow('Locked after inactivity.'), minutes * 60000);
}
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => { touch(); resetIdle(); }, true);
}

async function lockNow(message = '') {
  session = null;
  clearKeyCache();
  codeCache.clear();
  clearTimeout(idleTimer);
  rows = [];
  $('accounts').replaceChildren();
  editingId = null;
  importItems = [];
  try { await sessionStore.remove('unlock'); await chrome.alarms.clear(ALARM); } catch { /* ignore */ }
  showGate();
  if (message) setMsg('gate-msg', message, true);
}

/* ================= unlock / create ================= */

function showGate() {
  const existing = Boolean(vaultEnv || pendingBackup);
  const restoring = Boolean(pendingBackup && !vaultEnv);
  $('gate-title').textContent = restoring ? 'Restore your backup' : existing ? 'Welcome back' : 'Create your vault';
  $('gate-sub').textContent = restoring
    ? 'Enter the master password that was used when this backup was made.'
    : existing ? 'Enter your master password to unlock your accounts.'
      : 'Choose a master password. It encrypts everything on this device and cannot be recovered if you forget it.';
  $('confirm-row').hidden = existing;
  $('strength').hidden = existing;
  $('gate-submit').textContent = restoring ? 'Restore vault' : existing ? 'Unlock' : 'Create vault';
  $('restore-btn').hidden = existing;
  $('cancel-restore').hidden = !restoring;
  $('forgot').hidden = !vaultEnv;
  $('forgot-panel').hidden = true;
  $('master').autocomplete = existing ? 'current-password' : 'new-password';
  $('master').value = $('confirm').value = '';
  setMsg('gate-msg');
  updateStrength();
  show('gate');
  $('master').focus();
}

function updateStrength() {
  const password = $('master').value;
  const box = $('strength');
  if (!password) { box.dataset.level = ''; $('strength-text').textContent = 'At least 12 characters'; return; }
  const level = passwordScore(password);
  box.dataset.level = String(level);
  $('strength-text').textContent = ['Too short: use 12+ characters', 'Okay', 'Good', 'Strong', 'Excellent'][level];
}
$('master').addEventListener('input', updateStrength);

$('gate-form').addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('master').value;
  const existing = Boolean(vaultEnv || pendingBackup);
  if (!existing && password.length < 12) { setMsg('gate-msg', 'Use at least 12 characters.'); return; }
  if (!existing && password !== $('confirm').value) { setMsg('gate-msg', 'The two passwords do not match.'); return; }
  $('gate-fields').disabled = true;
  setMsg('gate-msg', 'Opening vault…', true);
  try {
    const opened = await navigator.locks.request('authvault-vault', async () => {
      const current = await readVault();
      if (vaultEnv && (!current || vaultEnv.salt !== current.salt)) throw new Error('The vault changed. Reopen AuthVault.');
      if (!vaultEnv && current) throw new Error('A vault already exists. Reopen AuthVault.');
      const source = current || pendingBackup;
      let result;
      if (source) {
        try { result = await openEnvelope(source, password); }
        catch (error) {
          if (error.message === 'Wrong password.' && !current) throw new Error('Wrong password, or the backup is damaged.');
          throw error;
        }
      } else {
        const salt = random(16);
        const bits = await deriveBits(password, salt, KDF_ITERATIONS);
        result = { key: await importKey(bits), bits, salt, iter: KDF_ITERATIONS, accounts: [] };
      }
      if (!current) {
        const stored = source && source.version === 2
          ? source : await seal(result.accounts, result.key, result.salt, result.iter);
        await writeVault(stored);
        vaultEnv = stored;
      } else vaultEnv = current;
      return result;
    });
    session = opened;
    pendingBackup = null;
    $('master').value = $('confirm').value = '';
    await persistSession();
    resetIdle();
    showList();
    if (pendingPlain) {
      const plain = pendingPlain; pendingPlain = null;
      showAdd();
      showImport(plain.accounts, plain);
    }
  } catch (error) {
    setMsg('gate-msg', error.message);
  } finally { $('gate-fields').disabled = false; }
});

$('restore-btn').addEventListener('click', () => $('restore').click());
let pendingPlain = null;   // plain accounts from a file, to offer for import right after the vault is created
$('restore').addEventListener('change', async () => {
  const file = $('restore').files[0];
  $('restore').value = '';
  if (!file) return;
  try {
    if (file.size > 2_100_000) throw new Error('That file is too large to be a backup.');
    const parsed = parseBackupText(await file.text());
    if (parsed.kind === 'envelope') {
      pendingBackup = parsed.value; pendingPlain = null;
      showGate();
    } else {
      pendingBackup = null; pendingPlain = parsed;
      showGate();
      const n = parsed.accounts.length;
      setMsg('gate-msg', `Found ${n} account${n === 1 ? '' : 's'} in that file. Choose a master password and you can pick which to import.`, true);
    }
  } catch (error) {
    pendingBackup = null; pendingPlain = null;
    showGate();
    setMsg('gate-msg', error.message || 'That is not a backup file AuthVault can read.');
  }
});
$('cancel-restore').addEventListener('click', () => { pendingBackup = null; pendingPlain = null; showGate(); });

$('forgot').addEventListener('click', () => {
  $('forgot-panel').hidden = false;
  $('erase-confirm').value = '';
  $('erase-go').disabled = true;
  $('erase-confirm').focus();
});
$('erase-cancel').addEventListener('click', () => { $('forgot-panel').hidden = true; });
$('erase-confirm').addEventListener('input', () => { $('erase-go').disabled = $('erase-confirm').value.trim() !== 'ERASE'; });
$('erase-go').addEventListener('click', eraseVault);

async function eraseVault() {
  await local.remove(['vault', 'deviceKey']);
  deviceMode = false;
  vaultEnv = null;
  pendingBackup = null;
  await saveSettings({ lastBackup: 0, bannerDismissed: false, askRemove: true, askExport: true });
  await lockNow();
  toast('Vault erased.');
}

/* ================= vault writes ================= */

async function mutate(transform) {
  const active = session;
  if (!active) throw new Error('The vault is locked.');
  return navigator.locks.request('authvault-vault', async () => {
    if (session !== active) throw new Error('The vault is locked.');
    const current = await readVault();
    if (!current || current.salt !== toB64(active.salt)) throw new Error('The vault changed. Lock and reopen it.');
    const accounts = transform(await unseal(current, active.key));
    const next = await seal(accounts, active.key, active.salt, active.iter);
    if (next.ciphertext.length > 1_900_000) throw new Error('Vault storage limit reached.');
    if (session !== active) throw new Error('The vault is locked.');
    await writeVault(next);
    vaultEnv = next;
    active.accounts = accounts;
    return accounts;
  });
}

// Ciphertexts this window wrote itself, so its own storage events are not mistaken for another window's edits.
const ownWrites = new Set();
async function writeVault(envelope, extra = {}) {
  ownWrites.add(envelope.ciphertext);
  try { await local.set({ vault: envelope, ...extra }); }
  catch (error) { ownWrites.delete(envelope.ciphertext); throw error; }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.vault || !session) return;
  const next = changes.vault.newValue;
  if (next && ownWrites.delete(next.ciphertext)) return;
  if (!next) { vaultEnv = null; lockNow('The vault was erased in another window.'); return; }
  if (next.salt !== toB64(session.salt)) {
    if (deviceMode) { location.reload(); return; }
    vaultEnv = next; lockNow('Your master password changed in another window. Unlock again.'); return; }
  if (vaultEnv && next.ciphertext === vaultEnv.ciphertext) return;
  const active = session;
  unseal(next, active.key).then(accounts => {
    if (session !== active) return;
    vaultEnv = next;
    active.accounts = accounts;
    if (currentView === 'list') renderList();
    else if (currentView === 'arrange') renderArrange();
  }).catch(() => {});
});

/* ================= account list ================= */

const MAX_PINS = 3;
const pinnedCount = items => items.filter(a => a.pinned).length;

// Pinned accounts first. After that: your own order (the order they are stored in) or A to Z.
const sortedAccounts = () => [...session.accounts].sort((a, b) =>
  (Number(b.pinned) - Number(a.pinned)) ||
  (settings.sort === 'custom' ? 0 :
    displayName(a).localeCompare(displayName(b), undefined, { sensitivity: 'base' }) ||
    a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })));

function showList() {
  show('list');
  renderList();
}

function renderList() {
  rows = [];
  const total = session.accounts.length;
  const needle = query.trim().toLowerCase();
  const items = sortedAccounts().filter(a =>
    !needle || a.issuer.toLowerCase().includes(needle) ||
    a.label.toLowerCase().includes(needle) || a.site?.includes(needle));
  const host = siteHostname(pageTab?.url);
  const { pinned, related, other } = accountsBySite(items, host);
  const group = (label, accounts) => accounts.length
    ? [h('h3', { class: 'arrange-h' }, label), ...accounts.map(buildCard)]
    : [];
  const cards = related.length
    ? [...group('Pinned', pinned), ...group('For ' + host, related), ...group('Other accounts', other)]
    : items.map(buildCard);
  $('accounts').replaceChildren(...cards);
  $('empty').hidden = total > 0;
  $('accounts').hidden = total === 0;
  document.querySelector('.searchbar').hidden = total === 0;
  $('no-match').hidden = !(total > 0 && items.length === 0);
  $('banner').hidden = !(total > 0 && !settings.lastBackup && !settings.bannerDismissed);
  tick();
}

function buildCard(account) {
  const row = { account, step: -1, nextStep: -1, code: '', revealUntil: 0 };
  const card = h('article', { class: 'acct', 'data-id': account.id });
  const name = displayName(account);
  row.codeBtn = h('button', {
    type: 'button', class: 'code-btn', 'aria-label': `Copy code for ${name}`,
    onclick: () => copyRow(row)
  }, '······');
  row.nextEl = h('span', { class: 'next' });
  row.bar = document.createElementNS(SVG_NS, 'circle');
  row.bar.setAttribute('class', 'bar');
  row.bar.setAttribute('cx', '18'); row.bar.setAttribute('cy', '18'); row.bar.setAttribute('r', '15');
  row.bar.setAttribute('stroke-linecap', 'round');
  const track = document.createElementNS(SVG_NS, 'circle');
  track.setAttribute('class', 'track');
  track.setAttribute('cx', '18'); track.setAttribute('cy', '18'); track.setAttribute('r', '15');
  const ringSvg = document.createElementNS(SVG_NS, 'svg');
  ringSvg.setAttribute('viewBox', '0 0 36 36');
  ringSvg.setAttribute('aria-hidden', 'true');
  ringSvg.append(track, row.bar);
  row.sec = h('span');
  row.card = card;
  const tools = h('div', { class: 'tools' },
    pageTab ? iconButton('fill', 'Fill into this page', () => fillRow(row)) : null,
    iconButton('star', account.pinned ? 'Unpin' : 'Pin to top', () => togglePin(account), account.pinned ? 'on' : ''),
    iconButton('pencil', 'Edit', () => openEdit(account.id)));
  card.append(
    h('div', { class: 'meta' },
      h('div', { class: 'name' }, h('span', { class: 'issuer' }, name)),
      h('div', { class: 'codeline' }, row.codeBtn, row.nextEl),
      account.issuer && account.label ? h('div', { class: 'label' }, account.label) : null),
    h('div', { class: 'ring' }, ringSvg, row.sec),
    tools);
  rows.push(row);
  return card;
}

function paintCode(row) {
  const masked = settings.hide && Date.now() > row.revealUntil;
  row.codeBtn.classList.toggle('masked', masked);
  row.codeBtn.textContent = !row.code ? '······'
    : masked ? '••• •••' : formatCode(row.code, settings.group);
  const showNext = row.card.classList.contains('soon') && row.next && !masked;
  row.nextEl.textContent = showNext ? '→ ' + formatCode(row.next, settings.group) : '';
}

// Codes already worked out for a (account, time step) so re-rendering the list never flashes empty.
const codeCache = new Map();
function codeAt(account, step) {
  const key = account.id + ':' + step;
  const hit = codeCache.get(key);
  if (hit) return Promise.resolve(hit);
  return generateCode(account, step * account.period).then(code => {
    if (codeCache.size > 3000) codeCache.clear();
    codeCache.set(key, code);
    return code;
  });
}

function tick() {
  if (!session) return;
  const ms = Date.now();
  const seconds = Math.floor(ms / 1000);
  for (const row of rows) {
    const period = row.account.period;
    const left = period - (seconds % period);
    const fraction = (period - ((ms / 1000) % period)) / period;
    row.bar.setAttribute('stroke-dashoffset', String(94.25 * (1 - fraction)));
    if (row.sec.textContent !== String(left)) row.sec.textContent = String(left);
    const soon = left <= 5;
    row.card.classList.toggle('urgent', soon);
    row.card.classList.toggle('warn', !soon && left <= 10);
    row.card.classList.toggle('soon', soon && period > 10);
    row.codeBtn.classList.toggle('urgent', soon);
    const step = Math.floor(seconds / period);
    if (row.step !== step) {
      row.step = step;
      row.next = '';
      const cached = codeCache.get(row.account.id + ':' + step);
      if (cached) { row.code = cached; paintCode(row); }
      codeAt(row.account, step).then(code => {
        if (session && row.step === step) { row.code = code; paintCode(row); }
      }).catch(() => { row.codeBtn.textContent = 'Error'; });
    }
    if (soon && row.nextStep !== step && period > 10) {
      row.nextStep = step;
      codeAt(row.account, step + 1).then(code => {
        if (session && row.step === step) { row.next = code; paintCode(row); }
      }).catch(() => {});
    }
    if (settings.hide && row.revealUntil && ms > row.revealUntil) { row.revealUntil = 0; paintCode(row); }
  }
}
setInterval(tick, 250);

function repaintAll() { for (const row of rows) paintCode(row); }

async function copyRow(row) {
  try {
    const code = await generateCode(row.account);
    await navigator.clipboard.writeText(code);
    if (settings.hide) { row.revealUntil = Date.now() + 10000; row.code = code; paintCode(row); }
    row.card.classList.add('copied');
    setTimeout(() => row.card.classList.remove('copied'), 900);
    toast('Copied ' + formatCode(code, settings.group));
  } catch { toast('Could not copy the code.', true); }
}

async function togglePin(account) {
  try {
    await mutate(items => {
      const current = items.find(item => item.id === account.id);
      if (current && !current.pinned && pinnedCount(items) >= MAX_PINS) {
        throw new Error(`You can pin up to ${MAX_PINS} accounts. Unpin one first.`);
      }
      return items.map(item => item.id === account.id ? { ...item, pinned: !item.pinned } : item);
    });
    if (currentView === 'arrange') renderArrange(); else renderList();
  } catch (error) { toast(error.message, true); }
}

async function fillRow(row) {
  if (!pageTab) return;
  let host = '';
  try { host = new URL(pageTab.url).hostname; } catch { /* ignore */ }
  try {
    const code = await generateCode(row.account);
    let filled = false;
    try {
      const results = await chrome.scripting.executeScript({ target: { tabId: pageTab.id, allFrames: true }, func: fillOtp, args: [code] });
      filled = results.some(r => r.result && r.result.filled);
    } catch {
      const results = await chrome.scripting.executeScript({ target: { tabId: pageTab.id }, func: fillOtp, args: [code] });
      filled = results.some(r => r.result && r.result.filled);
    }
    if (filled) {
      toast('Filled on ' + host);
      if (!IS_TAB) setTimeout(() => window.close(), 650);
    } else {
      await navigator.clipboard.writeText(code);
      toast('No code field found. Code copied instead.', true);
    }
  } catch { toast('AuthVault cannot fill on this page.', true); }
}

$('search').addEventListener('input', () => { query = $('search').value; renderList(); });
$('btn-add').addEventListener('click', showAdd);
$('empty-add').addEventListener('click', showAdd);
$('banner-x').addEventListener('click', async () => { await saveSettings({ bannerDismissed: true }); $('banner').hidden = true; });
$('banner-go').addEventListener('click', openSettings);
$('btn-lock').addEventListener('click', () => lockNow());
$('btn-settings').addEventListener('click', openSettings);
$('btn-tab').addEventListener('click', async () => {
  try {
    if (session && !deviceMode && settings.lockMinutes === 0) {
      const exp = Date.now() + 60000;
      await sessionStore.set({ unlock: { bits: toB64(session.bits), salt: toB64(session.salt), exp, once: true } });
      await chrome.alarms.create(ALARM, { delayInMinutes: 1 });
    }
    await chrome.tabs.create({ url: chrome.runtime.getURL('popup.html?view=tab') });
    window.close();
  } catch { toast('Could not open a tab.', true); }
});
if (IS_TAB) $('btn-tab').hidden = true;

for (const button of document.querySelectorAll('[data-back]')) {
  button.addEventListener('click', () => { if (session) showList(); });
}

/* ================= arrange accounts ================= */

let dragId = null;

function showArrange() {
  show('arrange');
  renderArrange();
}

function renderArrange(focus = null) {
  const list = sortedAccounts();
  const pins = pinnedCount(list);
  $('arrange-pins').textContent = `Pinned ${pins} of ${MAX_PINS}`;
  $('arrange-pin-hint').textContent = pins >= MAX_PINS ? 'Unpin one to pin another' : 'Tap the star to pin';
  const nodes = [];
  list.forEach((account, i) => {
    const prev = list[i - 1], next = list[i + 1];
    if (i === 0 && account.pinned) nodes.push(h('div', { class: 'arrange-h' }, 'Pinned'));
    if (prev && prev.pinned && !account.pinned) nodes.push(h('div', { class: 'arrange-h' }, 'Everything else'));
    const up = iconButton('up', 'Move up', () => moveBy(account.id, -1));
    const down = iconButton('down', 'Move down', () => moveBy(account.id, 1));
    up.disabled = !prev || prev.pinned !== account.pinned;
    down.disabled = !next || next.pinned !== account.pinned;
    up.dataset.dir = 'up'; down.dataset.dir = 'down';
    const row = h('div', { class: 'arow', 'data-id': account.id, draggable: 'true' },
      h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip')),
      h('div', { class: 'who' },
        h('span', { class: 'issuer' }, displayName(account)),
        account.issuer && account.label ? h('span', { class: 'label' }, account.label) : null),
      iconButton('star', account.pinned ? 'Unpin' : 'Pin to top', () => togglePin(account), account.pinned ? 'on' : ''),
      up, down);
    row.addEventListener('dragstart', event => {
      dragId = account.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', account.id);
      row.classList.add('dragging');
    });
    row.addEventListener('dragend', () => { dragId = null; clearDropMarks(); row.classList.remove('dragging'); });
    row.addEventListener('dragover', event => {
      const dragged = dragId && session.accounts.find(a => a.id === dragId);
      if (!dragged || dragged.id === account.id || Boolean(dragged.pinned) !== Boolean(account.pinned)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const box = row.getBoundingClientRect();
      clearDropMarks();
      row.classList.add(event.clientY > box.top + box.height / 2 ? 'drop-after' : 'drop-before');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'));
    row.addEventListener('drop', event => {
      event.preventDefault();
      const after = row.classList.contains('drop-after');
      clearDropMarks();
      if (dragId) moveTo(dragId, account.id, after);
    });
    nodes.push(row);
  });
  $('arrange-list').replaceChildren(...nodes);
  if (focus) {
    const row = $('arrange-list').querySelector(`[data-id="${focus.id}"]`);
    const wanted = row?.querySelector(`[data-dir="${focus.dir}"]:not(:disabled)`) || row?.querySelector('[data-dir]:not(:disabled)');
    wanted?.focus();
  }
}

function clearDropMarks() {
  for (const node of $('arrange-list').querySelectorAll('.drop-before, .drop-after')) node.classList.remove('drop-before', 'drop-after');
}

/** Store the accounts in exactly this order and switch the list to "My order". */
async function applyOrder(ids, focus = null) {
  try {
    await mutate(items => {
      const byId = new Map(items.map(a => [a.id, a]));
      const out = ids.map(id => byId.get(id)).filter(Boolean);
      for (const a of items) if (!ids.includes(a.id)) out.push(a);
      return out;
    });
    await saveSettings({ sort: 'custom' });
    renderArrange(focus);
  } catch (error) { toast(error.message, true); }
}

function moveBy(id, delta) {
  const list = sortedAccounts();
  const i = list.findIndex(a => a.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= list.length || Boolean(list[i].pinned) !== Boolean(list[j].pinned)) return;
  const ids = list.map(a => a.id);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  applyOrder(ids, { id, dir: delta < 0 ? 'up' : 'down' });
}

function moveTo(id, targetId, after) {
  const list = sortedAccounts();
  const moving = list.find(a => a.id === id), target = list.find(a => a.id === targetId);
  if (!moving || !target || id === targetId || Boolean(moving.pinned) !== Boolean(target.pinned)) return;
  const ids = list.map(a => a.id).filter(x => x !== id);
  ids.splice(ids.indexOf(targetId) + (after ? 1 : 0), 0, id);
  applyOrder(ids, { id, dir: 'up' });
}

$('s-arrange').addEventListener('click', showArrange);
$('arrange-done').addEventListener('click', showList);
$('s-sort').addEventListener('change', async () => { await saveSettings({ sort: $('s-sort').value }); });

/* ================= add account ================= */

let candidateSecret = null;

function showAdd() {
  resetAddForm();
  show('add');
  $('drop').focus();
}

function resetAddForm() {
  $('add-form').reset();
  $('f-period').value = '30';
  $('f-source').type = 'password';
  $('add-form').querySelector('[data-eye]').firstChild.firstChild.setAttribute('href', '#i-eye');
  setMsg('add-msg');
  $('preview').hidden = true;
  $('add-main').hidden = false;
  $('import-panel').hidden = true;
  $('btn-scan-tab').hidden = !pageTab;
  $('add-submit').disabled = false;
  importItems = [];
  candidateSecret = null;
}

function applyParsed(parsed) {
  if (parsed.issuer) $('f-issuer').value = parsed.issuer;
  if (parsed.label) $('f-label').value = parsed.label;
  $('f-source').value = parsed.secret;
  $('f-algo').value = parsed.algorithm;
  $('f-digits').value = String(parsed.digits);
  $('f-period').value = String(parsed.period);
  if (parsed.algorithm !== 'SHA-1' || parsed.digits !== 6 || parsed.period !== 30) document.querySelector('.adv').open = true;
}

/** Handle text that came from a QR code or was pasted: a key, an otpauth link or a Google export. */
function applySource(text, fromScan = false) {
  setMsg('add-msg');
  try {
    const kind = classifySource(text);
    if (kind === 'migration') {
      const result = parseMigration(text);
      showImport(result.accounts, result);
    } else if (kind === 'otpauth') {
      applyParsed(parseOtpauth(text));
      updatePreview();
      if (fromScan) { toast('QR code read. Check the details and add it.'); $('add-submit').focus(); }
    } else if (fromScan) {
      if (!/^[A-Za-z2-7\s=-]{8,}$/.test(text.trim())) throw new Error('That QR code is not an authenticator setup code.');
      $('f-source').value = text.trim();
      updatePreview();
      toast('Setup key read from the QR code.');
    } else updatePreview();
  } catch (error) { setMsg('add-msg', error.message); $('preview').hidden = true; }
}

function updatePreview() {
  const secret = $('f-source').value;
  if (!secret.trim() || classifySource(secret) !== 'key') { $('preview').hidden = true; return; }
  try {
    const account = cleanAccount({
      label: 'preview', secret, algorithm: $('f-algo').value,
      digits: Number($('f-digits').value), period: Number($('f-period').value)
    });
    generateCode(account).then(code => {
      if ($('f-source').value !== secret) return;
      $('preview-code').textContent = formatCode(code, settings.group);
      $('preview').hidden = false;
    }).catch(() => { $('preview').hidden = true; });
  } catch { $('preview').hidden = true; }
}

for (const id of ['f-source', 'f-algo', 'f-digits', 'f-period']) {
  $(id).addEventListener('input', () => {
    const value = $('f-source').value.trim();
    if (id === 'f-source' && /^otpauth/i.test(value)) applySource(value);
    else { setMsg('add-msg'); updatePreview(); }
  });
}
$('f-source').addEventListener('paste', event => {
  const text = (event.clipboardData?.getData('text') || '').trim();
  if (/\n/.test(text) && /otpauth/i.test(text)) { event.preventDefault(); handleBulk(text); }
});

function handleBulk(text) {
  const found = [];
  let skipped = 0, batch = null;
  for (const line of text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    try {
      const kind = classifySource(line);
      if (kind === 'otpauth') found.push(parseOtpauth(line));
      else if (kind === 'migration') {
        const result = parseMigration(line);
        found.push(...result.accounts);
        skipped += result.skipped;
        batch = result;
      } else skipped++;
    } catch { skipped++; }
  }
  if (!found.length) { setMsg('add-msg', 'No authenticator links found in that text.'); return; }
  showImport(found, { skipped, batchSize: batch?.batchSize ?? 1, batchIndex: batch?.batchIndex ?? 0 });
}

async function submitAdd(event) {
  event.preventDefault();
  setMsg('add-msg');
  $('add-submit').disabled = true;
  try {
    const source = $('f-source').value.trim();
    const kind = classifySource(source);
    if (kind === 'migration') { applySource(source); return; }
    let fields;
    if (kind === 'otpauth') {
      fields = parseOtpauth(source);
      if ($('f-issuer').value.trim()) fields.issuer = $('f-issuer').value;
      if ($('f-label').value.trim()) fields.label = $('f-label').value;
    } else {
      fields = {
        issuer: $('f-issuer').value, label: $('f-label').value, secret: source,
        algorithm: $('f-algo').value, digits: Number($('f-digits').value), period: Number($('f-period').value)
      };
    }
    const account = cleanAccount({ ...fields, created: Date.now() });
    await mutate(items => {
      if (items.length >= MAX_ACCOUNTS) throw new Error('Vault storage limit reached.');
      if (items.some(item => sameAccount(item, account))) throw new Error('That account is already saved.');
      return [...items, account];
    });
    query = ''; $('search').value = '';
    showList();
    toast(`Added ${displayName(account)}`);
  } catch (error) { setMsg('add-msg', error.message); }
  finally { $('add-submit').disabled = false; }
}
$('add-form').addEventListener('submit', submitAdd);

/* ---- QR images: file, paste, drop, current tab ---- */

async function handleImage(blob) {
  setMsg('add-msg');
  try {
    const text = await decodeBlob(blob);
    if (!text) throw new Error('No QR code found in that image. Try a larger or sharper picture, or type the key in.');
    applySource(text, true);
  } catch (error) { setMsg('add-msg', error.message); }
}

$('drop').addEventListener('click', () => $('qr-file').click());
$('drop').addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); $('qr-file').click(); }
});
$('qr-file').addEventListener('change', () => {
  const file = $('qr-file').files[0];
  $('qr-file').value = '';
  if (file) handleImage(file);
});
for (const type of ['dragenter', 'dragover']) {
  $('v-add').addEventListener(type, event => { event.preventDefault(); $('drop').classList.add('over'); });
}
for (const type of ['dragleave', 'drop']) {
  $('v-add').addEventListener(type, () => $('drop').classList.remove('over'));
}
$('v-add').addEventListener('drop', event => {
  event.preventDefault();
  const file = [...(event.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
  if (file) handleImage(file);
  else setMsg('add-msg', 'Drop an image that contains a QR code.');
});
document.addEventListener('paste', event => {
  if (!session || (currentView !== 'add' && currentView !== 'list')) return;
  const file = [...(event.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (!file) return;
  event.preventDefault();
  if (currentView === 'list') showAdd();
  handleImage(file);
});

$('btn-scan-tab').addEventListener('click', async () => {
  if (!pageTab) return;
  setMsg('add-msg');
  $('btn-scan-tab').disabled = true;
  try {
    let dataUrl;
    try { dataUrl = await chrome.tabs.captureVisibleTab(pageTab.windowId, { format: 'png' }); }
    catch { throw new Error('AuthVault cannot capture this page. Reopen AuthVault from the toolbar while the QR code is on screen.'); }
    const text = await decodeBlob(dataUrlToBlob(dataUrl));
    if (!text) throw new Error('No QR code found on this tab. Make sure it is fully visible and not covered.');
    applySource(text, true);
  } catch (error) { setMsg('add-msg', error.message); }
  finally { $('btn-scan-tab').disabled = false; }
});

/* ---- bulk / Google Authenticator import ---- */

function showImport(candidates, info = {}) {
  importItems = [];
  let invalid = 0;
  for (const raw of candidates) {
    try {
      const account = cleanAccount({ ...raw, created: Date.now() });
      importItems.push({ account, checked: true, duplicate: session.accounts.some(a => sameAccount(a, account)) });
    } catch { invalid++; }
  }
  for (const item of importItems) if (item.duplicate) item.checked = false;
  if (!importItems.length) { setMsg('add-msg', 'No usable accounts were found in that data.'); return; }
  const skipped = (info.skipped || 0) + invalid;
  const parts = [];
  if (skipped) parts.push(`${skipped} skipped (counter-based or unsupported).`);
  if (info.batchSize > 1) parts.push(`This is part ${info.batchIndex + 1} of ${info.batchSize}: scan the other codes afterwards.`);
  $('import-title').textContent = `Found ${importItems.length} account${importItems.length === 1 ? '' : 's'}`;
  $('import-sub').textContent = parts.join(' ') || 'Choose which ones to add to your vault.';
  setMsg('import-msg');
  renderImport();
  $('add-main').hidden = true;
  $('import-panel').hidden = false;
}

function renderImport() {
  $('import-list').replaceChildren(...importItems.map(item => {
    const account = item.account;
    const box = h('input', { type: 'checkbox', 'aria-label': 'Import ' + displayName(account) });
    box.checked = item.checked;
    box.addEventListener('change', () => { item.checked = box.checked; updateImportCount(); });
    const avatar = h('div', { class: 'avatar', 'aria-hidden': 'true' }, initialOf(account));
    return h('label', { class: 'import-item' }, box, avatar,
      h('div', {}, h('span', { class: 'issuer' }, displayName(account)),
        account.issuer && account.label ? h('span', { class: 'label' }, account.label) : null),
      item.duplicate ? h('small', {}, 'Already added') : null);
  }));
  updateImportCount();
}

function updateImportCount() {
  const n = importItems.filter(i => i.checked).length;
  $('import-count').textContent = `${n} selected`;
  $('import-go').textContent = n === 1 ? 'Import 1 account' : `Import ${n} accounts`;
  $('import-go').disabled = n === 0;
  $('import-all').checked = n === importItems.length;
}
$('import-all').addEventListener('change', () => {
  for (const item of importItems) item.checked = $('import-all').checked;
  renderImport();
});
$('import-cancel').addEventListener('click', () => {
  importItems = [];
  $('import-panel').hidden = true;
  $('add-main').hidden = false;
});
$('import-go').addEventListener('click', async () => {
  const chosen = importItems.filter(i => i.checked).map(i => i.account);
  $('import-go').disabled = true;
  try {
    let added = 0;
    await mutate(items => {
      const out = [...items];
      for (const account of chosen) {
        if (out.length >= MAX_ACCOUNTS) throw new Error('Vault storage limit reached.');
        if (!out.some(existing => sameAccount(existing, account))) { out.push(account); added++; }
      }
      return out;
    });
    showList();
    toast(`Imported ${added} account${added === 1 ? '' : 's'}`);
  } catch (error) { setMsg('import-msg', error.message); $('import-go').disabled = false; }
});

/* ================= master-password prompt ================= */

let modalResolve = null;

/** Ask for the master password. Resolves true once it is verified, false if cancelled. */
function askMaster({ title, text, action = 'Confirm', danger = false }) {
  return new Promise(resolve => {
    if (modalResolve) closeModal(false);
    $('modal-title').textContent = title;
    $('modal-text').textContent = text;
    $('modal-go').textContent = action;
    $('modal-go').className = 'btn small ' + (danger ? 'danger' : 'primary');
    $('modal-pw').value = '';
    setMsg('modal-msg');
    $('modal').hidden = false;
    modalResolve = resolve;
    $('modal-pw').focus();
  });
}

function closeModal(result) {
  $('modal').hidden = true;
  $('modal-pw').value = '';
  const done = modalResolve;
  modalResolve = null;
  if (done) done(result);
}

$('modal-cancel').addEventListener('click', () => closeModal(false));
$('modal').addEventListener('mousedown', event => { if (event.target === $('modal')) closeModal(false); });
$('modal-form').addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('modal-pw').value;
  if (!password) { setMsg('modal-msg', 'Enter your master password.'); return; }
  $('modal-go').disabled = true;
  setMsg('modal-msg', 'Checking…', true);
  try {
    await openEnvelope(await readVault(), password);
    closeModal(true);
  } catch (error) {
    setMsg('modal-msg', error.message === 'Wrong password.' ? 'That is not your master password.' : error.message);
    $('modal-pw').select();
  } finally { $('modal-go').disabled = false; }
});

/** kind is 'remove' or 'export'. Skips the prompt when the person turned it off in Settings. */
function confirmAction(kind, options) {
  const needed = kind === 'remove' ? settings.askRemove : settings.askExport;
  return needed ? askMaster(options) : Promise.resolve(true);
}

/* ================= edit account ================= */

function openEdit(id) {
  const account = session.accounts.find(a => a.id === id);
  if (!account) return;
  editingId = id;
  $('e-issuer').value = account.issuer;
  $('e-label').value = account.label;
  $('e-site').value = account.site || '';
  $('e-use-site').hidden = !siteHostname(pageTab?.url);
  $('e-secret').value = account.secret;
  $('e-secret').type = 'password';
  $('e-meta').textContent = `${account.algorithm} · ${account.digits} digits · ${account.period} seconds`;
  setMsg('edit-msg');
  $('edit-delete-confirm').hidden = true;
  $('edit-delete').hidden = false;
  $('e-del-name').textContent = displayName(account);
  show('edit');
  $('e-issuer').focus();
}

$('e-use-site').addEventListener('click', () => {
  $('e-site').value = siteHostname(pageTab?.url);
});

$('edit-form').addEventListener('submit', async event => {
  event.preventDefault();
  setMsg('edit-msg');
  const id = editingId;
  try {
    const issuer = $('e-issuer').value, label = $('e-label').value;
    const siteInput = $('e-site').value.trim();
    const site = siteHostname(siteInput);
    if (!issuer.trim() && !label.trim()) throw new Error('Add a name for this account.');
    if (siteInput && !site) throw new Error('Enter a valid website or domain.');
    await mutate(items => items.map(item => item.id === id
      ? cleanAccount({ ...item, issuer, label, site }) : item));
    showList();
    toast('Saved');
  } catch (error) { setMsg('edit-msg', error.message); }
});
async function removeEditing() {
  const id = editingId;
  try {
    await mutate(items => items.filter(item => item.id !== id));
    showList();
    toast('Account removed');
  } catch (error) { setMsg('edit-msg', error.message); }
}
$('edit-delete').addEventListener('click', async () => {
  if (settings.askRemove) {
    const account = session.accounts.find(a => a.id === editingId);
    const ok = await askMaster({
      title: `Remove ${account ? displayName(account) : 'this account'}?`,
      text: "Enter your master password to remove this account. Make sure you can still sign in to that service another way: its codes can't be recovered.",
      action: 'Remove', danger: true
    });
    if (ok) await removeEditing();
  } else { $('edit-delete').hidden = true; $('edit-delete-confirm').hidden = false; }
});
$('edit-delete-cancel').addEventListener('click', () => { $('edit-delete').hidden = false; $('edit-delete-confirm').hidden = true; });
$('edit-delete-go').addEventListener('click', removeEditing);

/* ================= settings ================= */

const UNPROTECTED = 'Anyone who can open this browser profile will be able to read your accounts. Backups you download stay encrypted.';

function renderPolicy() {
  $('s-ask-unlock').checked = !deviceMode;
  $('s-ask-remove').checked = settings.askRemove;
  $('s-ask-export').checked = settings.askExport;
  $('s-ask-none').checked = deviceMode && !settings.askRemove && !settings.askExport;
  $('s-lock').disabled = deviceMode;
  $('btn-lock').hidden = deviceMode;
  $('row-lock').classList.toggle('off', deviceMode);
  $('lock-small').textContent = deviceMode ? 'Not needed: AuthVault opens without a password' : 'Ask for the password again after';
}

/** on = open without a password (key kept on this device); off = back to password unlock. */
async function setDeviceMode(on) {
  if (on) {
    await local.set({ deviceKey: { bits: toB64(session.bits), salt: toB64(session.salt) } });
    deviceMode = true;
    clearTimeout(idleTimer);
    await sessionStore.remove('unlock');
    await chrome.alarms.clear(ALARM);
  } else {
    await local.remove('deviceKey');
    deviceMode = false;
    await persistSession();
    resetIdle();
  }
}

async function onPolicyChange(handler) {
  try { await handler(); } catch (error) { toast(error.message, true); }
  renderPolicy();
}

$('s-ask-unlock').addEventListener('change', () => onPolicyChange(async () => {
  if ($('s-ask-unlock').checked) { await setDeviceMode(false); toast('AuthVault will ask for your password to unlock'); return; }
  const ok = await askMaster({ title: 'Stop asking at unlock?', text: 'AuthVault will open without your master password. ' + UNPROTECTED, action: 'Turn off', danger: true });
  if (ok) await setDeviceMode(true);
}));
$('s-ask-remove').addEventListener('change', () => onPolicyChange(async () => {
  if ($('s-ask-remove').checked) { await saveSettings({ askRemove: true }); return; }
  const ok = await askMaster({ title: 'Stop asking before deleting?', text: 'Accounts and the vault can then be removed without your master password.', action: 'Turn off' });
  if (ok) await saveSettings({ askRemove: false });
}));
$('s-ask-export').addEventListener('change', () => onPolicyChange(async () => {
  if ($('s-ask-export').checked) { await saveSettings({ askExport: true }); return; }
  const ok = await askMaster({ title: 'Stop asking before exporting?', text: 'Backups, otpauth exports and setup keys can then be taken without your master password.', action: 'Turn off' });
  if (ok) await saveSettings({ askExport: false });
}));
$('s-ask-none').addEventListener('change', () => onPolicyChange(async () => {
  if ($('s-ask-none').checked) {
    const ok = await askMaster({ title: "Don't use the master password?", text: 'AuthVault will never ask for it. ' + UNPROTECTED + ' You can switch the prompts back on here at any time.', action: 'Turn off all prompts', danger: true });
    if (!ok) return;
    await setDeviceMode(true);
    await saveSettings({ askRemove: false, askExport: false });
  } else {
    await setDeviceMode(false);
    await saveSettings({ askRemove: true, askExport: true });
    toast('Master password prompts are back on');
  }
}));

function openSettings() {
  renderPolicy();
  $('s-lock').value = String(settings.lockMinutes);
  $('s-hide').checked = settings.hide;
  $('s-group').checked = settings.group;
  $('s-sort').value = settings.sort;
  for (const id of ['pw-form', 'imp-form', 'plain-form', 's-erase-panel']) $(id).hidden = true;
  for (const id of ['pw-msg', 'imp-msg', 'plain-msg']) setMsg(id);
  $('version').textContent = 'AuthVault ' + chrome.runtime.getManifest().version;
  show('settings');
}

$('s-lock').addEventListener('change', async () => {
  await saveSettings({ lockMinutes: Number($('s-lock').value) });
  await persistSession();
  resetIdle();
});
$('s-hide').addEventListener('change', async () => { await saveSettings({ hide: $('s-hide').checked }); repaintAll(); });
$('s-group').addEventListener('change', async () => { await saveSettings({ group: $('s-group').checked }); repaintAll(); });
function togglePanel(id, focusId) {
  const panel = $(id);
  const open = panel.hidden;
  for (const other of ['pw-form', 'imp-form', 'plain-form', 's-erase-panel']) $(other).hidden = true;
  panel.hidden = !open;
  if (open && focusId) $(focusId).focus();
}

$('s-pw-toggle').addEventListener('click', () => {
  $('pw-old').value = $('pw-new').value = $('pw-new2').value = '';
  setMsg('pw-msg');
  togglePanel('pw-form', 'pw-old');
});
$('pw-cancel').addEventListener('click', () => { $('pw-form').hidden = true; });
$('pw-form').addEventListener('submit', async event => {
  event.preventDefault();
  const oldPassword = $('pw-old').value, next = $('pw-new').value;
  if (next.length < 12) { setMsg('pw-msg', 'Use at least 12 characters for the new password.'); return; }
  if (next !== $('pw-new2').value) { setMsg('pw-msg', 'The new passwords do not match.'); return; }
  $('pw-go').disabled = true;
  setMsg('pw-msg', 'Re-encrypting…', true);
  try {
    await navigator.locks.request('authvault-vault', async () => {
      const current = await readVault();
      if (!session || !current || current.salt !== toB64(session.salt)) throw new Error('The vault changed. Lock and reopen it.');
      const checked = await openEnvelope(current, oldPassword);
      const salt = random(16);
      const bits = await deriveBits(next, salt, KDF_ITERATIONS);
      const key = await importKey(bits);
      const stored = await seal(checked.accounts, key, salt, KDF_ITERATIONS);
      await writeVault(stored, deviceMode ? { deviceKey: { bits: toB64(bits), salt: toB64(salt) } } : {});
      vaultEnv = stored;
      session = { key, bits, salt, iter: KDF_ITERATIONS, accounts: checked.accounts };
    });
    await persistSession();
    $('pw-form').hidden = true;
    toast('Master password changed');
  } catch (error) {
    setMsg('pw-msg', error.message === 'Wrong password.' ? 'Your current password is wrong.' : error.message);
  } finally { $('pw-go').disabled = false; }
});

$('s-backup').addEventListener('click', async () => {
  const ok = await confirmAction('export', { title: 'Download a backup?', text: 'Enter your master password to download an encrypted backup.', action: 'Download' });
  if (!ok) return;
  try {
    const stored = await readVault();
    if (!stored || !session || stored.salt !== toB64(session.salt)) throw new Error('The vault changed. Lock and reopen it.');
    download(`authvault-backup-${today()}.json`, JSON.stringify(stored), 'application/json');
    await saveSettings({ lastBackup: Date.now() });
    toast('Encrypted backup downloaded');
  } catch (error) { toast(error.message, true); }
});

let pendingImportEnvelope = null;
$('s-import').addEventListener('click', () => $('s-import-file').click());
$('s-import-file').addEventListener('change', async () => {
  const file = $('s-import-file').files[0];
  $('s-import-file').value = '';
  if (!file) return;
  try {
    if (file.size > 2_100_000) throw new Error('That file is too large to be a backup.');
    const parsed = parseBackupText(await file.text());
    if (parsed.kind === 'envelope') {
      pendingImportEnvelope = parsed.value;
      $('imp-pw').value = '';
      setMsg('imp-msg');
      togglePanel('imp-form', 'imp-pw');
    } else {
      showAdd();
      showImport(parsed.accounts, parsed);
    }
  } catch (error) { toast(error.message || 'AuthVault cannot read that file.', true); }
});
$('imp-cancel').addEventListener('click', () => { $('imp-form').hidden = true; pendingImportEnvelope = null; });
$('imp-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!pendingImportEnvelope) return;
  $('imp-go').disabled = true;
  setMsg('imp-msg', 'Decrypting…', true);
  try {
    const opened = await openEnvelope(pendingImportEnvelope, $('imp-pw').value);
    let added = 0;
    await mutate(items => {
      const out = [...items];
      let pins = pinnedCount(out);
      for (const account of opened.accounts) {
        if (out.length >= MAX_ACCOUNTS) throw new Error('Vault storage limit reached.');
        if (!out.some(existing => sameAccount(existing, account))) {
          const pinned = Boolean(account.pinned) && pins < MAX_PINS;
          if (pinned) pins++;
          out.push({ ...account, id: crypto.randomUUID(), pinned }); added++;
        }
      }
      return out;
    });
    pendingImportEnvelope = null;
    $('imp-form').hidden = true;
    toast(`Imported ${added} new account${added === 1 ? '' : 's'}`);
  } catch (error) {
    setMsg('imp-msg', error.message === 'Wrong password.' ? 'Wrong password for that backup.' : error.message);
  } finally { $('imp-go').disabled = false; }
});

$('s-plain').addEventListener('click', () => { setMsg('plain-msg'); togglePanel('plain-form'); });
$('plain-cancel').addEventListener('click', () => { $('plain-form').hidden = true; });
$('plain-form').addEventListener('submit', async event => {
  event.preventDefault();
  const ok = await confirmAction('export', { title: 'Export without encryption?', text: 'Enter your master password to export your accounts as plain otpauth links.', action: 'Export', danger: true });
  if (!ok) return;
  try {
    const stored = await readVault();
    if (!stored || !session || stored.salt !== toB64(session.salt)) throw new Error('The vault changed. Lock and reopen it.');
    const accounts = await unseal(stored, session.key);
    download(`authvault-accounts-UNENCRYPTED-${today()}.txt`, accounts.map(otpauthUri).join('\n') + '\n', 'text/plain');
    $('plain-form').hidden = true;
    toast('Exported. Delete the file when you are done.');
  } catch (error) { setMsg('plain-msg', error.message); }
});

$('s-erase').addEventListener('click', () => { $('s-erase-confirm').value = ''; $('s-erase-go').disabled = true; togglePanel('s-erase-panel', 's-erase-confirm'); });
$('s-erase-cancel').addEventListener('click', () => { $('s-erase-panel').hidden = true; });
$('s-erase-confirm').addEventListener('input', () => { $('s-erase-go').disabled = $('s-erase-confirm').value.trim() !== 'ERASE'; });
$('s-erase-go').addEventListener('click', async () => {
  const ok = await confirmAction('remove', { title: 'Erase the whole vault?', text: 'Enter your master password to delete every account from this browser.', action: 'Erase vault', danger: true });
  if (ok) await eraseVault();
});

/* ================= global bits ================= */

document.addEventListener('click', async event => {
  const eye = event.target.closest('[data-eye]');
  if (!eye) return;
  const input = $(eye.dataset.eye);
  const reveal = input.type === 'password';
  if (reveal && eye.dataset.eye === 'e-secret') {
    const ok = await confirmAction('export', { title: 'Show setup key?', text: "Enter your master password to reveal this account's setup key.", action: 'Show' });
    if (!ok) return;
  }
  input.type = reveal ? 'text' : 'password';
  eye.setAttribute('aria-label', (reveal ? 'Hide ' : 'Show ') + (eye.dataset.eye === 'master' || eye.dataset.eye === 'confirm' ? 'password' : 'setup key'));
  eye.firstChild.firstChild.setAttribute('href', reveal ? '#i-eye-off' : '#i-eye');
});

document.addEventListener('keydown', event => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
  if (event.key === 'Escape') {
    if (!$('modal').hidden) { closeModal(false); return; }
    if (currentView === 'list' && query) { $('search').value = ''; query = ''; renderList(); }
    else if (['add', 'edit', 'settings', 'arrange'].includes(currentView) && session) showList();
  } else if (event.key === '/' && currentView === 'list' && !typing) {
    event.preventDefault();
    $('search').focus();
  }
});

/* ================= start ================= */

async function findPageTab() {
  if (IS_TAB) return null;
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab && /^https?:\/\//i.test(tab.url || '')) return tab;
  } catch { /* no access */ }
  return null;
}

async function init() {
  try {
    await loadSettings();
    pageTab = await findPageTab();
    vaultEnv = await readVault();
    if (vaultEnv) {
      const restored = await restoreSession(vaultEnv);
      if (restored) {
        session = restored;
        touch();
        resetIdle();
        showList();
        return;
      }
    }
    showGate();
  } catch {
    show('gate');
    setMsg('gate-msg', 'Browser storage is unavailable.');
  }
}

init();
