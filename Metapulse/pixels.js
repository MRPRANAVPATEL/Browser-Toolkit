export const names = {
  meta: 'Meta Pixel', ga4: 'Google Analytics 4', ua: 'Universal Analytics', gtm: 'Google Tag Manager', ads: 'Google Ads',
  hubspot: 'HubSpot', tiktok: 'TikTok Pixel', linkedin: 'LinkedIn Insight', pinterest: 'Pinterest Tag',
  hotjar: 'Hotjar', clarity: 'Microsoft Clarity'
}
export const metaChecklist = ['ViewContent', 'AddToCart', 'InitiateCheckout', 'AddPaymentInfo', 'Purchase']
export const ga4Checklist = ['view_item', 'add_to_cart', 'begin_checkout', 'add_payment_info', 'purchase']

export function analyzePixels(raw, main = {}) {
  const trackers = new Map()
  const tracker = key => {
    if (!trackers.has(key)) trackers.set(key, {key, name: names[key], ids: new Map(), events: new Map(), notes: new Set(), scriptSeen: false})
    return trackers.get(key)
  }
  const addId = (key, id, source) => {
    if (!id) return
    const item = tracker(key)
    if (!item.ids.has(id)) item.ids.set(id, new Set())
    item.ids.get(id).add(source)
  }
  const addEvent = (key, id, name, time, params = {}) => {
    const item = tracker(key)
    const mapKey = (id || '') + '|' + name
    const existing = item.events.get(mapKey)
    if (existing) {
      existing.count++
      existing.t = time
      existing.params = {...existing.params, ...Object.fromEntries(Object.entries(params).filter(([, value]) => value))}
    } else {
      item.events.set(mapKey, {name, pixelId: id || '', count: 1, t: time, firstT: time, params})
    }
  }

  // Script tags
  for (const src of raw.scripts ?? []) {
    let url
    try { url = new URL(src) } catch { continue }
    const host = url.hostname
    const tag = url.searchParams.get('id') ?? ''
    if (/connect\.facebook\.net$/.test(host) && /fbevents/.test(url.pathname)) tracker('meta').scriptSeen = true
    else if (/googletagmanager\.com$/.test(host) && url.pathname === '/gtm.js') { tracker('gtm').scriptSeen = true; addId('gtm', tag, 'script tag') }
    else if (/googletagmanager\.com$/.test(host) && url.pathname === '/gtag/js') {
      tracker(tag.startsWith('AW-') ? 'ads' : tag.startsWith('UA-') ? 'ua' : 'ga4').scriptSeen = true
      addId(tag.startsWith('AW-') ? 'ads' : tag.startsWith('UA-') ? 'ua' : 'ga4', tag, 'script tag')
    } else if (/google-analytics\.com$/.test(host) && /\/(analytics|ga)\.js$/.test(url.pathname)) tracker('ua').scriptSeen = true
    else if (/hs-scripts\.com$/.test(host)) { tracker('hubspot').scriptSeen = true; addId('hubspot', url.pathname.match(/(\d+)\.js/)?.[1], 'script tag') }
    else if (/hsforms\.net$/.test(host)) tracker('hubspot').scriptSeen = true
    else if (/hotjar\.com$/.test(host)) { tracker('hotjar').scriptSeen = true; addId('hotjar', url.pathname.match(/hotjar-(\d+)/)?.[1], 'script tag') }
    else if (/clarity\.ms$/.test(host)) { tracker('clarity').scriptSeen = true; addId('clarity', url.pathname.match(/tag\/([a-z0-9]+)/)?.[1], 'script tag') }
    else if (/analytics\.tiktok\.com$/.test(host)) { tracker('tiktok').scriptSeen = true; addId('tiktok', url.searchParams.get('sdkid'), 'script tag') }
    else if (/licdn\.com$/.test(host) && /insight/.test(url.pathname)) tracker('linkedin').scriptSeen = true
    else if (/pinimg\.com$/.test(host) && /\/ct\//.test(url.pathname)) tracker('pinterest').scriptSeen = true
  }

  // Inline code
  const initCounts = new Map()
  for (const hit of raw.inline ?? []) {
    if (hit.vendor === 'hubspot') {
      const [portal, form] = hit.id.split('/')
      addId('hubspot', portal, 'inline code')
      if (form) tracker('hubspot').notes.add('Embedded form ' + form + ' (portal ' + portal + ')')
      continue
    }
    addId(hit.vendor, hit.id, 'inline code')
    if (hit.vendor === 'meta') initCounts.set(hit.id, (initCounts.get(hit.id) ?? 0) + 1)
  }
  for (const hit of raw.noscript ?? []) addId(hit.vendor, hit.id, 'noscript fallback')

  // Runtime state in the page
  if (main.fbq) {
    tracker('meta').scriptSeen = true
    for (const id of main.fbq.pixels ?? []) addId('meta', id, 'live in page')
    if (main.fbq.version) tracker('meta').notes.add('fbevents ' + main.fbq.version)
  }
  for (const id of main.gtm ?? []) {
    if (id.startsWith('GTM-')) addId('gtm', id, 'live in page')
    else if (id.startsWith('G-')) addId('ga4', id, 'live in page')
    else if (id.startsWith('AW-')) addId('ads', id, 'live in page')
    else if (id.startsWith('UA-')) addId('ua', id, 'live in page')
  }

  // Network requests that already happened on this page load
  for (const entry of raw.resources ?? []) {
    let url
    try { url = new URL(entry.url) } catch { continue }
    const q = url.searchParams
    if (/(^|\.)facebook\.com$/.test(url.hostname) && /^\/tr\/?$/.test(url.pathname)) {
      const id = q.get('id') ?? ''
      const event = q.get('ev') ?? ''
      if (!id || !event || q.get('noscript') === '1') continue
      addId('meta', id, 'network')
      addEvent('meta', id, event, entry.t, {
        value: q.get('cd[value]'), currency: q.get('cd[currency]'), contentIds: q.get('cd[content_ids]'),
        contentType: q.get('cd[content_type]'), numItems: q.get('cd[num_items]'), eventId: q.get('eid')
      })
    } else if (/\/g\/collect$/.test(url.pathname) && q.has('tid')) {
      const id = q.get('tid')
      addId('ga4', id, 'network')
      addEvent('ga4', id, q.get('en') || 'event (batched)', entry.t, {
        value: q.get('epn.value') || q.get('ep.value'), currency: q.get('cu') || q.get('ep.currency'), transaction: q.get('ep.transaction_id')
      })
    } else if (/\/collect$/.test(url.pathname) && /^UA-/.test(q.get('tid') ?? '')) {
      addId('ua', q.get('tid'), 'network')
      addEvent('ua', q.get('tid'), q.get('t') === 'event' ? 'event: ' + (q.get('ea') || '') : q.get('t') || 'hit', entry.t)
    } else if (/googleadservices\.com$|doubleclick\.net$/.test(url.hostname) && /\/(?:1p-)?(?:view)?(?:through)?conversion\/(\d+)/.test(url.pathname)) {
      const id = 'AW-' + url.pathname.match(/conversion\/(\d+)/)[1]
      addId('ads', id, 'network')
      addEvent('ads', id, 'conversion' + (q.get('label') ? ' ' + q.get('label') : ''), entry.t, {value: q.get('value'), currency: q.get('currency_code')})
    } else if (/hsforms\.com$|hubspot\.com$/.test(url.hostname)) {
      const submit = url.pathname.match(/submit\/(?:secure\/)?(\d+)\/([0-9a-f-]+)/) ?? url.pathname.match(/uploads\/form\/v2\/(\d+)\/([0-9a-f-]+)/)
      if (submit) {
        addId('hubspot', submit[1], 'network')
        addEvent('hubspot', submit[1], 'form submission ' + submit[2], entry.t)
      } else if (/__ptq\.gif/.test(url.pathname)) {
        addId('hubspot', q.get('a'), 'network')
        addEvent('hubspot', q.get('a') ?? '', 'tracking hit', entry.t)
      }
    }
  }

  // Cookies
  for (const name of raw.cookies ?? []) {
    if (/^_fbp|^_fbc/.test(name)) tracker('meta').notes.add('Cookie ' + name)
    else if (/^_ga|^_gid|^_gcl/.test(name)) tracker('ga4').notes.add('Cookie ' + name)
    else if (/^hubspotutk|^__hs/.test(name)) tracker('hubspot').notes.add('Cookie ' + name)
    else if (/^_ttp/.test(name)) tracker('tiktok').notes.add('Cookie ' + name)
    else if (/^_clck|^_clsk/.test(name)) tracker('clarity').notes.add('Cookie ' + name)
    else if (/^_hj/.test(name)) tracker('hotjar').notes.add('Cookie ' + name)
  }

  const order = Object.keys(names)
  const list = Array.from(trackers.values())
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .map(item => ({
      key: item.key, name: item.name, scriptSeen: item.scriptSeen, notes: Array.from(item.notes),
      ids: Array.from(item.ids, ([id, sources]) => ({id, sources: Array.from(sources)})),
      events: Array.from(item.events.values()).sort((a, b) => a.firstT - b.firstT)
    }))

  const findings = []
  const add = (level, text) => findings.push({level, text})
  const find = key => list.find(item => item.key === key)
  const meta = find('meta')
  if (meta) {
    if (!meta.ids.length) add('warn', 'The Meta Pixel script loads but no pixel ID was found. It may not be initialised.')
    else if (!meta.events.length) add('info', 'No Meta events were seen yet. They may be waiting for cookie consent, blocked by an ad blocker, or not fired on this page.')
    for (const [id, count] of initCounts) {
      if (count > 1) add('warn', 'Pixel ' + id + ' is initialised ' + count + ' times in the page code. This often means a double install (theme, plugin or tag manager).')
    }
    if (meta.ids.length > 1) add('info', meta.ids.length + ' different Meta pixel IDs are on this page: ' + meta.ids.map(item => item.id).join(', ') + '.')
    for (const event of meta.events) {
      if (event.name === 'PageView' && event.count > 1) add('warn', 'PageView fired ' + event.count + ' times for pixel ' + event.pixelId + '. This inflates counts unless the site is a single-page app.')
      if (event.name === 'Purchase' && (!event.params.value || !event.params.currency)) add('warn', 'The Purchase event for pixel ' + event.pixelId + ' is missing a value or currency.')
    }
    const withoutEid = meta.events.filter(event => ['Purchase', 'AddToCart', 'InitiateCheckout', 'Lead'].includes(event.name) && !event.params.eventId)
    if (withoutEid.length) add('info', 'No event_id on ' + withoutEid.map(event => event.name).join(', ') + '. It is needed to de-duplicate with the Conversions API.')
  }
  const ga4 = find('ga4')
  if (ga4 && ga4.ids.length && !ga4.events.length) add('info', 'Google Analytics 4 is configured but no hits were seen yet.')
  if (find('ua')) add('warn', 'Universal Analytics (UA-) is installed. It stopped processing data in July 2023, so migrate to GA4.')
  if (find('gtm') && list.some(item => item.key === 'ga4' && item.ids.some(id => id.sources.includes('inline code') || id.sources.includes('script tag')))) {
    add('info', 'Both Google Tag Manager and a direct gtag.js tag are present. Check that GA4 is not counting twice.')
  }
  if (!list.length) add('info', 'No tracking pixels or tag managers were detected on this page.')

  const seenMeta = new Set(meta?.events.map(event => event.name))
  const dataLayer = (main.dataLayer ?? []).map(item => {
    if (item.gtag) return {label: 'gtag ' + item.gtag.join(' '), detail: ''}
    if (!item.event) return null
    const detail = [item.value != null && item.value !== '' ? 'value ' + item.value + (item.currency ? ' ' + item.currency : '') : '',
      item.items != null ? item.items + ' item(s)' : '', item.transaction ? 'transaction ' + item.transaction : ''].filter(Boolean).join(' · ')
    return {label: String(item.event), detail}
  }).filter(Boolean)
  const seenGa4 = new Set([...(ga4?.events.map(event => event.name) ?? []), ...dataLayer.map(item => item.label)])

  return {
    trackers: list, findings, dataLayer,
    checklists: {
      meta: meta ? metaChecklist.map(name => ({name, seen: seenMeta.has(name)})) : null,
      ga4: ga4 || find('gtm') ? ga4Checklist.map(name => ({name, seen: seenGa4.has(name)})) : null
    }
  }
}
