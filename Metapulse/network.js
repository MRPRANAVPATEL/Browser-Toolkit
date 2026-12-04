// Serialized into the current tab by chrome.scripting. Keep dependencies inside.
export async function auditPage(pageUrl, links, kind) {
  const site = new URL(pageUrl)
  if (location.href !== pageUrl) return {changed: true}

  async function request(url, method) {
    return fetch(url, {
      method,
      credentials: 'omit',
      redirect: 'manual',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(7000)
    })
  }

  function describe(response) {
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      return {result: 'Redirect', status: response.status || null}
    }
    if (response.ok) return {result: 'OK', status: response.status}
    const code = response.status
    const result = [401, 403, 429].includes(code) ? 'Restricted' : code >= 400 ? 'HTTP error' : 'Unavailable'
    return {result, status: code || null}
  }

  function discard(response) {
    response.body?.cancel().catch(() => {})
  }

  async function probe(url) {
    try {
      let response = await request(url, 'HEAD')
      if (response.status === 405 || response.status === 501) response = await request(url, 'GET')
      const xRobots = response.headers.get('x-robots-tag') || ''
      discard(response)
      return {url, ...describe(response), xRobots}
    } catch {
      return {url, result: 'Unavailable', status: null, xRobots: ''}
    }
  }

  async function read(url, limit) {
    try {
      const response = await request(url, 'GET')
      const outcome = {url, ...describe(response), text: ''}
      if (!response.ok || !response.body) {
        discard(response)
        return outcome
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let remaining = limit
      try {
        while (remaining > 0) {
          const {done, value} = await reader.read()
          if (done) break
          const usable = value.subarray(0, remaining)
          outcome.text += decoder.decode(usable, {stream: true})
          remaining -= usable.length
        }
        outcome.text += decoder.decode()
      } finally {
        reader.cancel().catch(() => {})
      }
      return outcome
    } catch {
      return {url, result: 'Unavailable', status: null, text: ''}
    }
  }

  const actionSegment = /(?:^|\/)(?:logout|log-out|signout|sign-out|wp-admin|wp-login\.php|admin|checkout|cart|delete|remove|unsubscribe)(?:\/|$)/i
  function safeAddress(raw) {
    try {
      const url = new URL(raw, site)
      if (url.origin !== site.origin || url.username || url.password || url.search || actionSegment.test(url.pathname)) return ''
      url.hash = ''
      return url.href
    } catch {
      return ''
    }
  }

  if (kind === 'links') {
    const targets = [...new Set(links.map(safeAddress).filter(Boolean))].slice(0, 40)
    const results = []
    for (let i = 0; i < targets.length; i += 6) {
      results.push(...await Promise.all(targets.slice(i, i + 6).map(probe)))
    }
    return {results}
  }

  // Skip credentialed, query-string and action URLs for the header probe.
  const headerUrl = safeAddress(pageUrl)
  const [header, robots] = await Promise.all([
    headerUrl ? probe(headerUrl) : Promise.resolve({url: pageUrl, result: 'Skipped', status: null, xRobots: ''}),
    read(new URL('/robots.txt', site).href, 160000)
  ])
  const rules = robots.text.split(/\r?\n/).filter(line => /^\s*(?:user-agent|allow|disallow|sitemap)\s*:/i.test(line))
  const declared = [...new Set(rules
    .filter(line => /^\s*sitemap\s*:/i.test(line))
    .map(line => line.replace(/^\s*sitemap\s*:\s*/i, '').replace(/\s*#.*$/, '').trim())
    .filter(Boolean))].slice(0, 20)
  const defaultSitemap = new URL('/sitemap.xml', site).href
  const candidates = (declared.length ? declared : [defaultSitemap]).slice(0, 5)
  const sitemaps = await Promise.all(candidates.map(async address => {
    const url = safeAddress(address)
    if (!url) return {url: address, result: 'Skipped', status: null}
    const item = await read(url, 10000)
    const xml = /<(?:[a-z0-9_-]+:)?(urlset|sitemapindex)(?:\s|>)/i.test(item.text)
    return {url, status: item.status, result: item.result === 'OK' && !xml ? 'XML sitemap not detected' : item.result}
  }))
  return {
    header,
    robots: {url: robots.url, status: robots.status, result: robots.result, rules: rules.slice(0, 30)},
    sitemaps,
    sitemapCount: declared.length || 1
  }
}
