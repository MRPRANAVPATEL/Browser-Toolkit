// Runs in the page (or the popup) and must stay self-contained: it is serialized by chrome.scripting.
export async function checkBatch(urls) {
  const out = {}
  const queue = urls.slice()
  const options = signal => ({redirect: 'follow', cache: 'no-store', credentials: 'omit', signal})
  async function run(url) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 9000)
    try {
      let res = await fetch(url, {method: 'HEAD', ...options(controller.signal)})
      if ([400, 403, 405, 501].includes(res.status)) {
        res = await fetch(url, {method: 'GET', ...options(controller.signal)})
        res.body?.cancel?.()
      }
      out[url] = {status: res.status, redirected: res.redirected, finalUrl: res.redirected ? res.url : ''}
    } catch (error) {
      out[url] = {status: 0, error: error.name === 'AbortError' ? 'timeout' : 'network'}
    } finally {
      clearTimeout(timer)
    }
  }
  const workers = Array.from({length: 6}, async () => {
    while (queue.length) await run(queue.shift())
  })
  await Promise.all(workers)
  return out
}

export function classify(result) {
  if (!result) return {level: 'unknown', label: '–'}
  if (!result.status) return {level: 'warn', label: result.error === 'timeout' ? 'Timeout' : 'Failed'}
  if (result.status >= 400) return {level: 'error', label: String(result.status)}
  if (result.redirected) return {level: 'warn', label: result.status + ' ↪'}
  return {level: 'ok', label: String(result.status)}
}

export function linkSummary(links, results) {
  const checked = links.filter(link => results[link.href])
  const counts = {ok: 0, warn: 0, error: 0}
  for (const link of checked) counts[classify(results[link.href]).level]++
  return {checked: checked.length, ...counts}
}
