export const limits = {titleMin: 30, titleMax: 60, titlePx: 580, descMin: 70, descMax: 160}

const strip = url => url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
const chars = text => Array.from(text).length

export function analyze(page, ctx = {}) {
  const findings = []
  const passes = []
  const add = (level, text) => findings.push({level, text})
  const pass = text => passes.push(text)

  // Title
  const title = page.titles.find(Boolean) ?? ''
  if (!page.titles.length) add('error', 'The title tag is missing.')
  else if (!title) add('error', 'The title tag is empty.')
  else {
    const length = chars(title)
    if (length > limits.titleMax || (ctx.titlePx && ctx.titlePx > limits.titlePx)) {
      add('warn', 'The title is ' + length + ' characters' + (ctx.titlePx ? ' (about ' + Math.round(ctx.titlePx) + ' px)' : '') + ' and may be cut off in search results.')
    } else if (length < limits.titleMin) {
      add('info', 'The title is short (' + length + ' characters). Aim for ' + limits.titleMin + '–' + limits.titleMax + '.')
    } else pass('Title length looks good (' + length + ' characters).')
  }
  if (page.titles.length > 1) add('warn', 'Found ' + page.titles.length + ' title tags. Only one should exist.')

  // Description
  const description = page.descriptions.find(Boolean) ?? ''
  if (!page.descriptions.length) add('warn', 'The meta description is missing.')
  else if (!description) add('warn', 'The meta description is empty.')
  else {
    const length = chars(description)
    if (length > limits.descMax) add('warn', 'The meta description is ' + length + ' characters and may be truncated (about ' + limits.descMax + ' is the limit).')
    else if (length < limits.descMin) add('info', 'The meta description is short (' + length + ' characters). Aim for ' + limits.descMin + '–' + limits.descMax + '.')
    else pass('Meta description length looks good (' + length + ' characters).')
  }
  if (page.descriptions.length > 1) add('warn', 'Found ' + page.descriptions.length + ' meta descriptions.')

  // Canonical
  const canonical = page.canonicals.find(item => item.url)?.url ?? ''
  if (!page.canonicals.length) add('warn', 'No canonical tag found.')
  else if (page.canonicals.some(item => item.raw && !item.url)) add('error', 'A canonical tag has an invalid web URL.')
  else if (!page.canonicals.some(item => item.raw)) add('warn', 'The canonical tag has no value.')
  else {
    if (page.canonicals.length > 1) add('warn', 'Found ' + page.canonicals.length + ' canonical tags.')
    if (canonical && new URL(canonical).hostname !== new URL(page.url).hostname) add('warn', 'The canonical points to a different host (' + new URL(canonical).hostname + ').')
    else if (canonical && page.canonicals.length === 1) pass('A canonical URL is set.')
  }

  // Indexing directives
  for (const {key, value} of page.robots) {
    if (/(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(value)) add('warn', key + ' meta says ' + value + '. Search engines will not index this page (expected on staging).')
  }
  const xRobots = page.headers?.xRobots ?? ''
  if (/(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(xRobots)) add('warn', 'The X-Robots-Tag header says ' + xRobots + '.')
  if (!page.robots.some(item => /noindex|none/i.test(item.value)) && !/noindex|none/i.test(xRobots)) pass('The page can be indexed.')

  // Basics
  if (!page.lang) add('warn', 'The <html> element has no lang attribute.')
  else pass('Language is declared (' + page.lang + ').')
  if (!page.viewport) add('warn', 'No viewport meta tag. The page may not be mobile friendly.')
  else pass('Viewport meta tag is present.')
  if (page.protocol !== 'https:') add('warn', 'The page is not served over HTTPS.')
  else pass('Served over HTTPS.')
  if (page.mixed?.count) add('error', page.mixed.count + ' insecure (http) resource(s) load on this https page.')
  else if (page.protocol === 'https:') pass('No mixed content found.')
  if (!page.favicons?.length) add('info', 'No favicon link found in the page head.')

  // Headings
  if (page.h1Total === 0) add('warn', 'No H1 heading found.')
  else if (page.h1Total > 1) add('warn', 'Found ' + page.h1Total + ' H1 headings. One is the usual recommendation.')
  else pass('Exactly one H1 heading.')

  // Images
  if (page.images.missing) add('warn', page.images.missing + ' image(s) have no alt attribute.')
  else if (page.images.total) pass('Every image has an alt attribute.')

  // Structured data
  if (page.schema.invalid.length) add('error', 'Malformed JSON-LD in block(s): ' + page.schema.invalid.join(', ') + '.')
  else if (page.schema.blocks) pass('Structured data parses correctly (' + Object.keys(page.schema.types).join(', ') + ').')
  else add('info', 'No JSON-LD structured data found.')

  // Social
  if (!page.openGraph.title && !page.openGraph.image) add('info', 'No Open Graph tags. Shared links will use generic previews.')
  else if (!page.openGraph.image) add('info', 'No og:image. Shared links will have no picture.')
  else pass('Open Graph image is set.')

  // Hreflang
  if (page.hreflang?.length) {
    const self = [canonical, page.url].filter(Boolean).map(strip)
    if (!page.hreflang.some(item => self.includes(strip(item.href)))) add('warn', 'hreflang tags exist but none points back to this page.')
    if (page.hreflang.length > 1 && !page.hreflang.some(item => item.lang === 'x-default')) add('info', 'No x-default hreflang. Consider adding one.')
    const seen = new Set()
    for (const item of page.hreflang) {
      if (seen.has(item.lang)) { add('warn', 'Duplicate hreflang value: ' + item.lang + '.'); break }
      seen.add(item.lang)
    }
  }

  // Crawling
  const robots = page.robotsTxt
  if (robots) {
    if (robots.status !== 200) add('info', 'No robots.txt found (HTTP ' + robots.status + ').')
    else if (robots.blocksAll) add('error', 'robots.txt blocks all crawlers (Disallow: /). Expected on staging, a problem on a live site.')
    else pass('robots.txt exists and allows crawling.')
  }
  if (robots && robots.status === 200 && !robots.sitemaps.length && !page.sitemap) add('info', 'No sitemap is declared in robots.txt.')
  if (page.sitemap) pass('Sitemap found with ' + page.sitemap.locs + ' ' + (page.sitemap.isIndex ? 'sitemaps' : 'URLs') + '.')
  else if (robots) add('info', 'No sitemap found at the usual locations.')

  // Links and migration leftovers
  if (page.stagingHosts?.length) add('warn', 'Links point to staging or temporary hosts: ' + page.stagingHosts.slice(0, 3).join(', ') + '.')
  if (page.linkTotals?.emptyText) add('info', page.linkTotals.emptyText + ' link(s) have no readable text.')
  if (page.wp?.isWordPress && /wordpress\s+\d/i.test(page.wp.generator)) add('info', 'The WordPress version is exposed in the generator tag (' + page.wp.generator + ').')

  return {findings, passes}
}

export function score(findings) {
  const penalty = findings.reduce((sum, item) => sum + (item.level === 'error' ? 12 : item.level === 'warn' ? 5 : 0), 0)
  const value = Math.max(0, 100 - penalty)
  const label = value >= 90 ? 'Excellent' : value >= 75 ? 'Good' : value >= 55 ? 'Needs work' : 'Poor'
  return {value, label}
}
