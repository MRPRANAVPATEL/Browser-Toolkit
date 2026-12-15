// Runs in the current tab's isolated extension world. Returns plain data for the popup.
(() => {
  const clean = value => (value ?? '').replace(/\s+/g, ' ').trim()
  const head = document.head
  const meta = Array.from(head.querySelectorAll('meta'), node => ({
    key: clean(node.getAttribute('name') || node.getAttribute('property') || node.getAttribute('http-equiv')).toLowerCase(),
    value: clean(node.getAttribute('content'))
  }))
  const values = key => meta.filter(tag => tag.key === key).map(tag => tag.value)
  const first = key => values(key).find(Boolean) || ''
  const resolve = value => {
    if (!value) return ''
    try {
      const url = new URL(value, document.baseURI)
      return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
    } catch { return '' }
  }

  const canonicals = Array.from(head.querySelectorAll('link[rel~="canonical" i]'), node => {
    const raw = clean(node.getAttribute('href'))
    return {raw, url: resolve(raw)}
  })
  const hreflang = Array.from(document.querySelectorAll('link[rel="alternate" i][hreflang]'), node => ({
    lang: clean(node.getAttribute('hreflang')).toLowerCase(), href: resolve(node.getAttribute('href'))
  }))
  const favicons = Array.from(head.querySelectorAll('link[rel~="icon" i], link[rel="apple-touch-icon" i]'), node => ({
    rel: clean(node.getAttribute('rel')), href: resolve(node.getAttribute('href'))
  })).filter(item => item.href)

  const allHeadings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  const headings = allHeadings.slice(0, 250).map((node, index) => ({
    index, level: Number(node.localName[1]), text: clean(node.textContent).slice(0, 250)
  }))

  const images = {total: 0, missing: 0, empty: 0, noLazy: 0, examples: []}
  for (const img of document.images) {
    images.total++
    const alt = img.getAttribute('alt')
    if (alt === null) {
      images.missing++
      if (images.examples.length < 30) {
        images.examples.push((img.currentSrc || img.getAttribute('src') || '').slice(0, 500) || '(no source)')
      }
    } else if (!alt.trim()) images.empty++
  }

  const schema = {blocks: 0, invalid: [], types: {}}
  const seen = new Map()
  for (const script of document.querySelectorAll('script[type="application/ld+json" i]')) {
    schema.blocks++
    let json
    try {
      json = JSON.parse(script.textContent)
    } catch {
      schema.invalid.push(schema.blocks)
      continue
    }
    const stack = [json]
    while (stack.length) {
      const node = stack.pop()
      if (!node || typeof node !== 'object') continue
      const type = node['@type']
      for (const key of Array.isArray(type) ? type : [type]) {
        if (typeof key === 'string' && key.trim()) seen.set(key, (seen.get(key) || 0) + 1)
      }
      for (const value of Object.values(node)) if (value && typeof value === 'object') stack.push(value)
    }
  }
  schema.types = Object.fromEntries(seen)

  const openGraph = {
    title: first('og:title'), description: first('og:description'),
    image: resolve(first('og:image') || first('og:image:url') || first('og:image:secure_url')),
    url: resolve(first('og:url')), type: first('og:type'), siteName: first('og:site_name')
  }
  const xCard = {
    title: first('twitter:title'), description: first('twitter:description'),
    image: resolve(first('twitter:image')), card: first('twitter:card')
  }

  // Text statistics
  const bodyText = (document.body?.innerText ?? '').slice(0, 400000)
  const tokens = bodyText.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
  const stop = new Set('the and for are but not you all can had her was one our out has have this that with from they will would there their what about which when your been more also into than them then some could other these those such only just over very make like where here while because should after before being does done each both its it\'s was were how any may too off new use per via our'.split(' '))
  const freq = new Map()
  for (const token of tokens) {
    if (token.length < 4 || stop.has(token) || /^\d+$/.test(token)) continue
    freq.set(token, (freq.get(token) || 0) + 1)
  }
  const text = {
    words: tokens.length,
    topWords: Array.from(freq).sort((a, b) => b[1] - a[1]).slice(0, 10)
  }

  // Links
  const linkMap = new Map()
  const linkTotals = {anchors: 0, internal: 0, external: 0, nofollow: 0, emptyText: 0, placeholders: 0, mailto: 0, tel: 0}
  const stagingPattern = /(^|\.)(localhost|staging|stage|dev|test|qa|uat)(\.|$)|\.(local|test|invalid|localhost)$|pantheonsite\.io$|wpengine\.com$|wpenginepowered\.com$|kinsta\.cloud$|cloudwaysapps\.com$|myftpupload\.com$|ngrok|\.sg-host\.com$|instawp\.xyz$|tempurl\.host$/i
  const stagingHosts = new Set()
  for (const anchor of document.querySelectorAll('a[href]')) {
    linkTotals.anchors++
    const raw = (anchor.getAttribute('href') || '').trim()
    if (!raw || raw === '#' || /^javascript:/i.test(raw)) { linkTotals.placeholders++; continue }
    if (/^mailto:/i.test(raw)) { linkTotals.mailto++; continue }
    if (/^tel:/i.test(raw)) { linkTotals.tel++; continue }
    let url
    try { url = new URL(raw, document.baseURI) } catch { continue }
    if (!['http:', 'https:'].includes(url.protocol)) continue
    const label = clean(anchor.textContent) || clean(anchor.getAttribute('aria-label')) || clean(anchor.querySelector('img')?.getAttribute('alt'))
    if (!label) linkTotals.emptyText++
    const rel = (anchor.getAttribute('rel') || '').toLowerCase()
    const internal = url.host === location.host
    internal ? linkTotals.internal++ : linkTotals.external++
    if (/nofollow/.test(rel)) linkTotals.nofollow++
    if (!internal && stagingPattern.test(url.hostname)) stagingHosts.add(url.hostname)
    url.hash = ''
    const key = url.href
    const existing = linkMap.get(key)
    if (existing) { existing.count++; if (!existing.text && label) existing.text = label.slice(0, 80); continue }
    if (linkMap.size >= 600) continue
    linkMap.set(key, {
      href: key, text: label.slice(0, 80), internal, count: 1,
      nofollow: /nofollow/.test(rel), sponsored: /sponsored/.test(rel), ugc: /ugc/.test(rel),
      blank: anchor.getAttribute('target') === '_blank'
    })
  }

  // Mixed content on https pages
  const mixed = []
  if (location.protocol === 'https:') {
    for (const node of document.querySelectorAll('img[src^="http:" i],script[src^="http:" i],iframe[src^="http:" i],source[src^="http:" i],video[src^="http:" i],audio[src^="http:" i],link[rel~="stylesheet"][href^="http:" i],form[action^="http:" i]')) {
      mixed.push((node.getAttribute('src') || node.getAttribute('href') || node.getAttribute('action')).slice(0, 300))
    }
  }

  // WordPress and stack hints from asset URLs
  const assetUrls = Array.from(document.querySelectorAll('link[href],script[src],img[src],source[srcset]'), node => node.getAttribute('href') || node.getAttribute('src') || node.getAttribute('srcset') || '')
  const headHtml = head.innerHTML.slice(0, 600000)
  const generator = first('generator')
  const plugins = new Map()
  let theme = ''
  for (const url of assetUrls) {
    const plugin = url.match(/\/wp-content\/plugins\/([^/?#]+)\//)
    if (plugin && !plugins.has(plugin[1])) plugins.set(plugin[1], url.match(/[?&]ver=([^&#]+)/)?.[1] ?? '')
    theme ||= url.match(/\/wp-content\/themes\/([^/?#]+)\//)?.[1] ?? ''
  }
  const isWordPress = /wordpress/i.test(generator) || plugins.size > 0 || !!theme ||
    assetUrls.some(url => /\/wp-(content|includes)\//.test(url)) || !!head.querySelector('link[rel="https://api.w.org/"]')
  const seoPlugin = /Yoast SEO/i.test(headHtml) ? 'Yoast SEO' : /Rank Math/i.test(headHtml) ? 'Rank Math'
    : /All in One SEO|AIOSEO/i.test(headHtml) ? 'All in One SEO' : /SEOPress/i.test(headHtml) ? 'SEOPress' : ''
  const wp = {isWordPress, generator, theme, seoPlugin, plugins: Array.from(plugins, ([slug, ver]) => ({slug, ver}))}

  const tryFetch = async (url, init = {}, timeout = 7000) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeout)
    try {
      return await fetch(url, {credentials: 'same-origin', cache: 'no-store', signal: controller.signal, ...init})
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  async function readHeaders() {
    let res = await tryFetch(location.href, {method: 'HEAD'})
    if (!res || [403, 405, 501].includes(res.status)) {
      const get = await tryFetch(location.href, {method: 'GET'})
      get?.body?.cancel?.()
      res = get || res
    }
    if (!res) return null
    const header = name => res.headers.get(name) || ''
    return {
      status: res.status, redirected: res.redirected, finalUrl: res.redirected ? res.url : '',
      xRobots: header('x-robots-tag'), link: header('link'), server: header('server'), poweredBy: header('x-powered-by'),
      cacheControl: header('cache-control'), contentEncoding: header('content-encoding'), contentType: header('content-type')
    }
  }

  async function readRobots() {
    const res = await tryFetch(location.origin + '/robots.txt')
    if (!res) return null
    const info = {status: res.status, blocksAll: false, sitemaps: [], disallowRules: 0, size: 0}
    if (res.status !== 200) return info
    const raw = (await res.text()).slice(0, 100000)
    info.size = raw.length
    if (/<html/i.test(raw.slice(0, 500))) { info.status = 404; return info }
    let agents = []
    let lastWasAgent = false
    for (const line of raw.split(/\r?\n/)) {
      const [field, ...rest] = line.replace(/#.*$/, '').split(':')
      const name = field.trim().toLowerCase()
      const value = rest.join(':').trim()
      if (name === 'user-agent') {
        agents = lastWasAgent ? [...agents, value.toLowerCase()] : [value.toLowerCase()]
        lastWasAgent = true
        continue
      }
      lastWasAgent = false
      if (name === 'sitemap' && value) info.sitemaps.push(value)
      if (name === 'disallow' && value) {
        info.disallowRules++
        if (value === '/' && agents.includes('*')) info.blocksAll = true
      }
    }
    return info
  }

  async function readSitemap(robots) {
    const candidates = [...(robots?.sitemaps ?? []), '/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml']
    for (const candidate of Array.from(new Set(candidates)).slice(0, 5)) {
      let url
      try { url = new URL(candidate, location.origin) } catch { continue }
      if (url.origin !== location.origin) continue
      const res = await tryFetch(url.href, {}, 6000)
      if (!res || res.status !== 200) continue
      const xml = (await res.text()).slice(0, 2000000)
      if (!/<(urlset|sitemapindex)[\s>]/i.test(xml)) continue
      return {url: url.href, locs: (xml.match(/<loc>/gi) ?? []).length, isIndex: /<sitemapindex[\s>]/i.test(xml)}
    }
    return null
  }

  return (async () => {
    const [headers, robots] = await Promise.all([readHeaders(), readRobots()])
    const sitemap = await readSitemap(robots)
    return {
      url: location.href, protocol: location.protocol, host: location.host,
      lang: clean(document.documentElement.getAttribute('lang')), charset: document.characterSet,
      viewport: first('viewport'), themeColor: first('theme-color'), generator, author: first('author'),
      titles: Array.from(head.querySelectorAll('title'), node => clean(node.textContent)),
      descriptions: values('description'), canonicals, hreflang, favicons,
      robots: meta.filter(tag => /^(robots|googlebot|googlebot-news|bingbot)$/.test(tag.key)),
      headings, headingTotal: allHeadings.length,
      h1Total: allHeadings.filter(node => node.localName === 'h1').length,
      images, schema, openGraph, xCard, text,
      links: Array.from(linkMap.values()), linkTotals, stagingHosts: Array.from(stagingHosts),
      mixed: {count: mixed.length, examples: mixed.slice(0, 10)}, wp, headers, robotsTxt: robots, sitemap
    }
  })()
})()
