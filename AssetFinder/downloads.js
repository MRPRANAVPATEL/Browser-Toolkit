function safeFilename(name) {
  const clean = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/^\.+|[. ]+$/g, '')
  if (!clean || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean)) {
    return 'image-' + (clean || 'file')
  }
  return Array.from(clean).slice(0, 90).join('')
}

async function queueDownloads(items) {
  const queued = []
  for (const item of items.slice(0, 400)) {
    const {id, url, name} = item
    if (typeof name !== 'string' || typeof url !== 'string' || !/^(?:https?:\/\/|data:image\/)/i.test(url)) continue
    try {
      await chrome.downloads.download({
        url,
        filename: 'Asset Finder/' + safeFilename(name),
        conflictAction: 'uniquify',
        saveAs: false
      })
      queued.push(id)
    } catch {
      // The popup can keep this item selected for a retry.
    }
  }
  return {queued}
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL('popup.html') || message?.type !== 'queue-downloads' || !Array.isArray(message.items)) return
  queueDownloads(message.items).then(respond, () => respond({queued: []}))
  return true
})
