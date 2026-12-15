// AuthVault service worker: locks the vault when the auto-lock alarm fires.
// The unlock key lives only in chrome.storage.session (memory, cleared when the browser closes).
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'authvault-autolock') chrome.storage.session.remove('unlock');
});
