import {historyKey, updateHistory} from './history.js'

let writes = Promise.resolve()

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL('popup.html') || message?.type !== 'history') return
  const {action, password, id} = message
  if (!['clear', 'generate', 'copy', 'delete'].includes(action)) return
  if (action === 'delete' && (typeof id !== 'string' || !id)) return
  if (['generate', 'copy'].includes(action) && (typeof password !== 'string' || !password)) return

  const update = writes.then(async () => {
    if (action === 'clear') {
      await chrome.storage.local.remove(historyKey)
      return
    }
    const state = await chrome.storage.local.get(historyKey)
    const entries = Array.isArray(state[historyKey]) ? state[historyKey] : []
    await chrome.storage.local.set({[historyKey]: updateHistory(entries, message)})
  })
  writes = update.catch(() => {})
  update.then(() => respond({ok: true}), () => respond({ok: false}))
  return true
})
