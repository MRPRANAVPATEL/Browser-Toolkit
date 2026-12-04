// Read a snapshot of the page. Return only provider names, IDs and event labels.
(() => {
  const platforms = ['Meta Pixel', 'GA4', 'GTM', 'HubSpot']
  const tags = new Map()
  const events = new Map()
  const layers = new Set(['dataLayer'])
  const safeEvent = value => typeof value === 'string' && /^[A-Za-z0-9_:. -]{1,80}$/.test(value) && value.trim() !== ''
  const safeId = (platform, value) => {
    const patterns = {'Meta Pixel': /^\d{1,24}$/, GA4: /^G-[A-Z0-9]{3,20}$/i, GTM: /^GTM-[A-Z0-9]{3,20}$/i, HubSpot: /^\d{1,24}$/}
    return typeof value === 'string' && patterns[platform]?.test(value) ? value.toUpperCase() : ''
  }

  function mark(platform, id, evidence) {
    id = safeId(platform, id)
    const tag = tags.get(platform) || {platform, ids: new Set(), evidence: new Set()}
    if (id && tag.ids.size < 30) tag.ids.add(id)
    tag.evidence.add(evidence)
    tags.set(platform, tag)
  }

  function event(platform, id, name, source) {
    mark(platform, id, source)
    if (!safeEvent(name)) return
    id = safeId(platform, id)
    const key = JSON.stringify([platform, id, name, source])
    const previous = events.get(key)
    if (previous) previous.count++
    else if (events.size < 150) events.set(key, {platform, id, name, source, count: 1})
  }

  function inspectUrl(value, observed) {
    let url
    try { url = new URL(value, document.baseURI) } catch { return }
    const host = url.hostname
    const path = url.pathname
    const query = url.searchParams
    if ((host === 'facebook.com' || host.endsWith('.facebook.com')) && /^\/tr\/?$/.test(path)) {
      if (observed) event('Meta Pixel', query.get('id'), query.get('ev'), 'Observed request')
      else mark('Meta Pixel', query.get('id'), 'Page resource')
    }
    if (host === 'connect.facebook.net' && /\/fbevents\.js$/.test(path)) mark('Meta Pixel', '', 'Pixel script')

    if ((host === 'google-analytics.com' || host.endsWith('.google-analytics.com') || host === 'analytics.google.com') && /\/g\/collect\/?$/.test(path)) {
      if (observed) event('GA4', query.get('tid'), query.get('en'), 'Observed request')
      else mark('GA4', query.get('tid'), 'Page resource')
    }
    if (host === 'www.googletagmanager.com' || host === 'googletagmanager.com') {
      const id = query.get('id')
      const layer = query.get('l')
      if (layer && /^[A-Za-z_$][A-Za-z0-9_$]{0,40}$/.test(layer) && layers.size < 10) layers.add(layer)
      if (path === '/gtag/js' && safeId('GA4', id)) mark('GA4', id, 'Tag script')
      if (path === '/gtm.js' || path === '/ns.html') mark('GTM', id, 'Container tag')
    }

    if (/^(?:js|js-[a-z0-9-]+)\.hs-scripts\.com$/.test(host)) {
      mark('HubSpot', path.match(/^\/(\d+)\.js$/)?.[1], 'Tracking script')
    }
    if (host.endsWith('.hs-analytics.net')) {
      mark('HubSpot', path.match(/\/(\d+)\.js$/)?.[1], 'Tracking script')
    }
    if (/^track(?:-[a-z0-9-]+)?\.hubspot\.com$/.test(host) && path === '/__ptq.gif') {
      if (observed) event('HubSpot', query.get('a'), query.get('n') || 'Tracking beacon', 'Observed request')
      else mark('HubSpot', query.get('a'), 'Page resource')
    }
  }

  const resources = performance.getEntriesByType('resource')
  for (const entry of resources.slice(-1500)) inspectUrl(entry.name, true)
  for (const node of Array.from(document.querySelectorAll('script[src], iframe[src], img[src]')).slice(0, 1200)) inspectUrl(node.src, false)

  for (const script of Array.from(document.querySelectorAll('script:not([src])')).slice(0, 120)) {
    const code = script.textContent.slice(0, 12000)
    for (const [, id] of code.matchAll(/\bfbq\s*\(\s*['"]init['"]\s*,\s*['"](\d{1,24})['"]/g)) mark('Meta Pixel', id, 'Declared in script')
    for (const [, id] of code.matchAll(/\bgtag\s*\(\s*['"]config['"]\s*,\s*['"](G-[A-Z0-9]{3,20})['"]/gi)) mark('GA4', id, 'Declared in script')
  }

  const google = window.google_tag_manager
  if (google && typeof google === 'object') {
    for (const key of Object.keys(google).slice(0, 100)) {
      if (safeId('GTM', key)) mark('GTM', key, 'Page runtime')
      if (safeId('GA4', key)) mark('GA4', key, 'Page runtime')
    }
  }
  for (const name of layers) {
    const queue = window[name]
    if (!Array.isArray(queue)) continue
    for (const item of queue.slice(-250)) {
      if (!item) continue
      if (item[0] === 'config' && safeId('GA4', item[1])) mark('GA4', item[1], 'Queued configuration')
      if (item[0] === 'event' && safeEvent(item[1])) event('GA4', item[2]?.send_to, item[1], 'Queued event')
      if (safeEvent(item.event) && !item.event.startsWith('gtm.')) event('Data layer', '', item.event, 'Queued event')
    }
  }
  const meta = window.fbq?.queue || window._fbq?.queue
  if (Array.isArray(meta)) {
    for (const item of meta.slice(-200)) {
      if (!item) continue
      if (item[0] === 'init') mark('Meta Pixel', String(item[1] ?? ''), 'Queued configuration')
      if (['track', 'trackCustom'].includes(item[0])) event('Meta Pixel', '', item[1], 'Queued event')
      if (['trackSingle', 'trackSingleCustom'].includes(item[0])) event('Meta Pixel', String(item[1] ?? ''), item[2], 'Queued event')
    }
  }
  if (Array.isArray(window._hsq)) {
    for (const item of window._hsq.slice(-200)) {
      if (item?.[0] === 'trackPageView') event('HubSpot', '', 'PageView', 'Queued event')
      if (item?.[0] === 'trackCustomBehavioralEvent') event('HubSpot', '', item[1]?.name, 'Queued event')
    }
  }

  return {
    tags: [...platforms, 'Data layer'].filter(platform => tags.has(platform)).map(platform => {
      const tag = tags.get(platform)
      return {platform, ids: [...tag.ids].sort(), evidence: [...tag.evidence]}
    }),
    events: [...events.values()],
    capturedAt: Date.now()
  }
})()
