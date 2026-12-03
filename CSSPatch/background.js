chrome.action.onClicked.addListener(async ({id: tabId}) => {
  if (tabId == null) return

  let message = ''
  try {
    await chrome.scripting.executeScript({
      target: {tabId},
      files: ['panel.js']
    })
  } catch {
    message = 'CSS Patch can’t edit this tab. Open a regular webpage.'
  }

  try {
    await Promise.all([
      chrome.action.setBadgeText({tabId, text: message ? '!' : ''}),
      chrome.action.setTitle({tabId, title: message || 'CSS Patch'})
    ])
  } catch {
    // The tab may have closed while the extension was opening.
  }
})
