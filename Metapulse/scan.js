(() => {
  const clean = value => (value ?? '').replace(/\s+/g, ' ').trim()
  const head = document.head
  const meta = Array.from(head.querySelectorAll('meta'), node => ({
    key: clean(node.getAttribute('name') || node.getAttribute('property')).toLowerCase(),
    value: clean(node.getAttribute('content'))
  }))
  const values = key => meta.filter(tag => tag.key === key).map(tag => tag.value)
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
  const alternates = Array.from(head.querySelectorAll('link[rel~="alternate" i][hreflang]'), node => ({
    language: clean(node.getAttribute('hreflang')),
    rawUrl: clean(node.getAttribute('href')),
    url: resolve(clean(node.getAttribute('href')))
  }))
  const links = new Map()
  for (const node of document.querySelectorAll('a[href]')) {
    const url = resolve(node.getAttribute('href'))
    if (!url) continue
    const parsed = new URL(url)
    if (parsed.username || parsed.password) continue
    const nofollow = (node.getAttribute('rel') || '').toLowerCase().split(/\s+/).includes('nofollow')
    const label = clean(node.textContent || node.getAttribute('aria-label')).slice(0, 120)
    const entry = links.get(url)
    if (entry) {
      entry.nofollow ||= nofollow
    } else if (links.size < 500) {
      links.set(url, {url, label, nofollow})
    }
  }
  const allHeadings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
  const headings = allHeadings.slice(0, 250).map((node, index) => ({
    index, level: Number(node.localName[1]), text: clean(node.textContent).slice(0, 250)
  }))
  const images = {total: 0, missing: 0, empty: 0, examples: []}
  for (const img of document.querySelectorAll('img')) {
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
  const first = key => values(key).find(Boolean) || ''
  const openGraph = {
    title: first('og:title'),
    description: first('og:description'),
    image: resolve(first('og:image') || first('og:image:url') || first('og:image:secure_url')),
    url: resolve(first('og:url')),
    type: first('og:type'),
    siteName: first('og:site_name')
  }
  const xCard = {
    title: first('twitter:title'),
    description: first('twitter:description'),
    image: resolve(first('twitter:image')),
    card: first('twitter:card')
  }
  return {
    url: location.href,
    titles: Array.from(head.querySelectorAll('title'), node => clean(node.textContent)),
    descriptions: values('description'),
    canonicals,
    robots: meta.filter(tag => /^(robots|googlebot|googlebot-news|bingbot)$/.test(tag.key)),
    headings, headingTotal: allHeadings.length,
    h1Total: allHeadings.filter(node => node.localName === 'h1').length,
    language: clean(document.documentElement.lang),
    alternates,
    links: Array.from(links.values()),
    images, schema, openGraph, xCard
  }
})()
