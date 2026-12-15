import {analyze, score, limits} from './review.js'
import {analyzePixels} from './pixels.js'
import {checkBatch, classify, linkSummary} from './links.js'
import {measure, clamp, breadcrumb} from './serp.js'
import {markdown, clientSummary, json, linksCsv} from './report.js'

const NS = 'http://www.w3.org/2000/svg'
const byId = id => document.getElementById(id)
const tabs = ['overview', 'preview', 'content', 'links', 'pixels']
const externalOrigins = ['https://*/*', 'http://*/*']

const iconPaths = {
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  export: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z"/>'
}

function setIcon(button, name) {
  button.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>'
}

function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (value === true) node.setAttribute(key, '')
    else if (value !== false && value != null) node.setAttribute(key, value)
  }
  node.append(...kids.filter(kid => kid != null && kid !== false))
  return node
}

/* ---------- settings ---------- */
const settingsKey = 'metapulse.settings'
const settings = {theme: 'auto', tab: 'overview', serp: 'desktop', linkFilter: 'all'}

async function loadSettings() {
  try {
    const saved = (await chrome.storage.local.get(settingsKey))[settingsKey]
    if (saved && typeof saved === 'object') {
      for (const key of Object.keys(settings)) if (typeof saved[key] === typeof settings[key]) settings[key] = saved[key]
    }
  } catch {
    // Defaults are fine.
  }
}

function saveSettings() {
  chrome.storage.local.set({[settingsKey]: settings}).catch(() => {})
}

/* ---------- state ---------- */
const state = {tabId: null, page: null, analysis: null, pixels: null, linkResults: {}, checking: false, hasExternal: false}
const status = byId('status')
const say = message => { status.textContent = message }

/* ---------- clipboard, download ---------- */
async function copyText(text, message = 'Copied.') {
  try {
    await navigator.clipboard.writeText(text)
    say(message)
  } catch {
    const scratch = h('textarea', {style: 'position:fixed;left:-9999px'})
    scratch.value = text
    document.body.append(scratch)
    scratch.select()
    let done = false
    try { done = document.execCommand('copy') } catch { /* fall through */ }
    scratch.remove()
    say(done ? message : 'Could not copy automatically.')
  }
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], {type}))
  const link = h('a', {href: url, download: filename})
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* ---------- small builders ---------- */
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')

function findingList(findings, emptyText) {
  if (!findings.length) return h('p', {class: 'sub', text: emptyText})
  const rank = {error: 0, warn: 1, info: 2, ok: 3}
  return h('ul', {class: 'findings'}, ...findings.slice().sort((a, b) => rank[a.level] - rank[b.level]).map(item =>
    h('li', {class: 'finding'}, h('span', {class: 'dot ' + item.level, title: item.level}), h('p', {text: item.text}))))
}

function tagRow(label, text, {count, meter, copy = true} = {}) {
  const top = h('div', {class: 'row-top'}, h('strong', {text: label}, count ? h('span', {class: 'count', text: count}) : null))
  if (copy && text) top.append(h('button', {type: 'button', class: 'small', text: 'Copy', onclick: () => copyText(text, label + ' copied.')}))
  const row = h('div', {class: 'row'}, top, h('p', {class: text ? 'value' : 'value mut', text: text || 'Not set'}))
  if (meter) row.append(h('div', {class: 'meter ' + meter.level}, h('i', {style: 'width:' + Math.min(100, meter.percent) + '%'})))
  return row
}

function fold(title, open, ...content) {
  return h('details', {class: 'fold', open: open || null}, h('summary', {text: title}), ...content)
}

function chip(text, className = '') {
  return h('span', {class: 'chip ' + className, text})
}

function emptyState(view, title, text) {
  view.replaceChildren(h('div', {class: 'empty'}, h('strong', {text: title}), text))
}

/* ---------- overview ---------- */
function ringColor(value) {
  return value >= 90 ? '#16a34a' : value >= 75 ? '#65a30d' : value >= 55 ? '#f59e0b' : '#ef4444'
}

function scoreRing(value) {
  const radius = 34
  const full = 2 * Math.PI * radius
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 84 84')
  svg.setAttribute('width', '84')
  svg.setAttribute('height', '84')
  for (const [stroke, offset] of [['var(--code)', 0], [ringColor(value), full * (1 - value / 100)]]) {
    const circle = document.createElementNS(NS, 'circle')
    for (const [name, v] of Object.entries({cx: 42, cy: 42, r: radius, fill: 'none', stroke, 'stroke-width': 8, 'stroke-linecap': 'round',
      'stroke-dasharray': full, 'stroke-dashoffset': offset})) circle.setAttribute(name, v)
    svg.append(circle)
  }
  return h('div', {class: 'ring', role: 'img', 'aria-label': 'SEO health ' + value + ' out of 100'}, svg, h('div', {class: 'num'}, h('span', {}, String(value), h('small', {text: 'of 100'}))))
}

function meterFor(length, min, max) {
  const level = length === 0 ? 'err' : length > max ? 'warn' : length < min ? 'warn' : 'ok'
  return {level, percent: (length / max) * 100}
}

function renderOverview() {
  const {page, analysis} = state
  const view = byId('view-overview')
  const result = score(analysis.findings)
  const counts = level => analysis.findings.filter(item => item.level === level).length
  const title = page.titles.find(Boolean) ?? ''
  const description = page.descriptions.find(Boolean) ?? ''
  const titlePx = title ? Math.round(measure(title, 'title')) : 0
  const canonical = page.canonicals.find(item => item.raw)
  const robots = page.robots.map(item => item.key + ': ' + item.value).join(' | ')

  const summary = h('div', {class: 'card score'}, scoreRing(result.value), h('div', {},
    h('h2', {text: result.label}),
    h('div', {class: 'pills'},
      h('span', {class: 'pill err', text: plural(counts('error'), 'error')}),
      h('span', {class: 'pill warn', text: plural(counts('warn'), 'warning')}),
      h('span', {class: 'pill', text: plural(counts('info'), 'tip')}),
      h('span', {class: 'pill ok', text: plural(analysis.passes.length, 'check') + ' passed'})),
    h('p', {class: 'note', text: 'SEO health of this page only.'})))

  const stats = h('div', {class: 'stats'},
    ...[[page.text.words.toLocaleString(), 'words'], [page.linkTotals.anchors, 'links'], [page.images.total, 'images'], [page.headingTotal, 'headings']]
      .map(([value, label]) => h('div', {class: 'stat'}, h('b', {text: String(value)}), h('span', {text: label}))))

  const findings = h('div', {class: 'card'}, h('h2', {text: 'Findings'}), findingList(analysis.findings, 'No issues found. Nice work.'))
  if (analysis.passes.length) {
    findings.append(fold('Passed checks (' + analysis.passes.length + ')', false, h('ul', {class: 'plain'}, ...analysis.passes.map(text => h('li', {text: '✓ ' + text})))))
  }

  const tagCard = h('div', {class: 'card'}, h('h2', {text: 'Key tags'}),
    tagRow('Title', title, {count: title ? Array.from(title).length + ' chars · ' + titlePx + ' px' : '', meter: meterFor(Array.from(title).length, limits.titleMin, limits.titleMax)}),
    tagRow('Meta description', description, {count: description ? Array.from(description).length + ' chars' : '', meter: meterFor(Array.from(description).length, limits.descMin, limits.descMax)}),
    tagRow('Canonical', canonical?.url || canonical?.raw || ''),
    tagRow('Robots', robots, {copy: false}),
    tagRow('Language', page.lang, {copy: false}),
    tagRow('Viewport', page.viewport, {copy: false}))

  const view_ = [summary, stats, findings, tagCard, stackCard(), technicalCard()]
  view.replaceChildren(...view_)
}

function stackCard() {
  const {wp} = state.page
  if (!wp.isWordPress && !wp.seoPlugin) return document.createDocumentFragment()
  const known = {elementor: 'Elementor', woocommerce: 'WooCommerce', 'gravityforms': 'Gravity Forms', 'contact-form-7': 'Contact Form 7', 'wpforms-lite': 'WPForms',
    'advanced-custom-fields': 'ACF', 'advanced-custom-fields-pro': 'ACF Pro', 'wordpress-seo': 'Yoast SEO', 'seo-by-rank-math': 'Rank Math', 'litespeed-cache': 'LiteSpeed Cache',
    'wp-rocket': 'WP Rocket', 'revslider': 'Slider Revolution', 'jetpack': 'Jetpack', 'wp-fastest-cache': 'WP Fastest Cache', 'wordfence': 'Wordfence', 'sitepress-multilingual-cms': 'WPML', 'polylang': 'Polylang'}
  const chips = []
  if (wp.isWordPress) chips.push(chip('WordPress' + (/\d/.test(wp.generator) ? ' ' + wp.generator.replace(/^wordpress\s*/i, '') : ''), 'on'))
  if (wp.theme) chips.push(chip('Theme: ' + wp.theme))
  if (wp.seoPlugin) chips.push(chip(wp.seoPlugin))
  const detected = wp.plugins.filter(plugin => known[plugin.slug]).map(plugin => known[plugin.slug])
  for (const name of new Set(detected)) if (name !== wp.seoPlugin) chips.push(chip(name))
  const rest = wp.plugins.length - wp.plugins.filter(plugin => known[plugin.slug]).length
  return h('div', {class: 'card'}, h('h2', {text: 'Detected stack'}), h('div', {class: 'chips'}, ...chips),
    h('p', {class: 'note', text: wp.plugins.length ? plural(wp.plugins.length, 'plugin') + ' load assets on this page' + (rest ? ' (' + rest + ' not listed above).' : '.') : 'No plugin assets seen on this page.'}),
    wp.plugins.length ? fold('All plugin assets', false, h('ul', {class: 'plain'}, ...wp.plugins.map(plugin => h('li', {}, h('code', {text: plugin.slug}), plugin.ver ? ' ' + plugin.ver : '')))) : null)
}

function technicalCard() {
  const {page} = state
  const head = page.headers
  const rows = []
  const row = (label, value, level) => rows.push(h('li', {}, h('strong', {text: label + ': '}), level ? h('span', {class: 'pill ' + level, text: value}) : value))
  if (head) {
    row('HTTP status', String(head.status) + (head.redirected ? ' (redirected)' : ''), head.status >= 400 ? 'err' : head.redirected ? 'warn' : 'ok')
    if (head.server) row('Server', head.server)
    if (head.poweredBy) row('X-Powered-By', head.poweredBy)
    row('Compression', head.contentEncoding || 'none reported')
    row('Cache-Control', head.cacheControl || 'not set')
    row('X-Robots-Tag', head.xRobots || 'not set')
  }
  const robots = page.robotsTxt
  if (robots) row('robots.txt', robots.status === 200 ? robots.disallowRules + ' disallow rule(s)' + (robots.blocksAll ? ' · blocks everything' : '') : 'not found', robots.status === 200 ? (robots.blocksAll ? 'err' : 'ok') : '')
  row('Sitemap', page.sitemap ? page.sitemap.locs + (page.sitemap.isIndex ? ' sitemaps' : ' URLs') : 'not found', page.sitemap ? 'ok' : '')
  if (page.sitemap) rows.push(h('li', {}, h('code', {text: page.sitemap.url})))
  row('Charset', page.charset)
  return h('div', {class: 'card'}, fold('Technical details', false, h('ul', {class: 'plain'}, ...rows)))
}

/* ---------- preview ---------- */
function renderPreview() {
  const {page} = state
  const view = byId('view-preview')
  const title = page.titles.find(Boolean) || '(no title)'
  const description = page.descriptions.find(Boolean) || ''
  const mobile = settings.serp === 'mobile'
  const titleBox = clamp(title, 'title', mobile ? 328 : limits.titlePx + 20, mobile ? 2 : 1)
  const descBox = description ? clamp(description, 'description', mobile ? 328 : 600, mobile ? 3 : 2) : {lines: ['No meta description. Search engines will pick text from the page.'], truncated: false}
  const titlePx = Math.round(measure(title, 'title'))
  const favicon = page.favicons[0]?.href

  const toggle = h('div', {class: 'seg', role: 'group', 'aria-label': 'Result style'},
    ...[['desktop', 'Desktop'], ['mobile', 'Mobile']].map(([mode, label]) => h('button', {
      type: 'button', 'aria-pressed': String(settings.serp === mode), text: label,
      onclick: () => { settings.serp = mode; saveSettings(); renderPreview() }
    })))

  const serp = h('div', {class: 'serp ' + (mobile ? 'mobile' : 'desktop')},
    h('div', {class: 'site'}, h('img', {class: 'fav', src: favicon || 'icons/16.png', alt: ''}), h('span', {class: 'crumb', text: breadcrumb(page.url)})),
    h('h3', {class: 't', text: titleBox.lines.join(' ')}),
    h('p', {class: 'd', text: descBox.lines.join(' ')}))
  const cut = []
  if (titleBox.truncated || titlePx > limits.titlePx) cut.push('title is likely truncated')
  if (descBox.truncated) cut.push('description is likely truncated')

  const social = (heading, data, fallbackTitle) => {
    const hasData = data.title || data.description || data.image
    return h('div', {class: 'card'}, h('h2', {text: heading}),
      hasData ? h('div', {class: 'social'},
        data.image ? h('img', {src: data.image, alt: ''}) : null,
        h('div', {class: 'body'}, h('p', {class: 'host', text: page.host}), h('p', {class: 'ttl', text: data.title || fallbackTitle}), h('p', {class: 'sub', text: data.description || ''})))
        : h('p', {class: 'sub', text: 'No tags found.'}),
      data.card ? h('p', {class: 'note', text: 'Card type: ' + data.card}) : null)
  }

  view.replaceChildren(
    h('div', {class: 'card'}, h('h2', {text: 'Google result preview'}), toggle, serp,
      h('p', {class: 'note', text: 'Title ' + titlePx + ' px of about ' + limits.titlePx + ' px. ' + (cut.length ? 'Heads up: ' + cut.join(' and ') + '.' : 'Both should display in full.') + ' Approximate: Google rewrites snippets.'})),
    social('Facebook / LinkedIn (Open Graph)', page.openGraph, page.titles.find(Boolean) || ''),
    social('X (Twitter)', page.xCard, page.openGraph.title || page.titles.find(Boolean) || ''))
}

/* ---------- content ---------- */
function jumpToHeading(index) {
  chrome.scripting.executeScript({
    target: {tabId: state.tabId}, args: [index],
    func: position => {
      const node = document.querySelectorAll('h1,h2,h3,h4,h5,h6')[position]
      if (!node) return
      node.scrollIntoView({block: 'center', behavior: 'smooth'})
      const previous = [node.style.outline, node.style.outlineOffset, node.style.backgroundColor]
      node.style.outline = '3px solid #2563eb'
      node.style.outlineOffset = '4px'
      node.style.backgroundColor = '#2563eb22'
      setTimeout(() => { [node.style.outline, node.style.outlineOffset, node.style.backgroundColor] = previous }, 1800)
    }
  }).catch(() => say('Could not scroll to that heading.'))
}

function renderContent() {
  const {page} = state
  const view = byId('view-content')
  const headingList = page.headings.length
    ? h('div', {}, ...page.headings.map(item => h('button', {
      type: 'button', class: 'heading-btn', style: 'padding-left:' + (6 + (item.level - 1) * 14) + 'px', title: 'Scroll to this heading', onclick: () => jumpToHeading(item.index)
    }, h('b', {text: 'H' + item.level}), item.text || '(empty heading)')))
    : h('p', {class: 'sub', text: 'No headings found.'})

  const imageBody = h('div', {},
    h('div', {class: 'pills'},
      h('span', {class: 'pill', text: page.images.total + ' total'}),
      h('span', {class: 'pill ' + (page.images.missing ? 'warn' : 'ok'), text: page.images.missing + ' missing alt'}),
      h('span', {class: 'pill', text: page.images.empty + ' empty alt (decorative)'})),
    page.images.examples.length ? h('ul', {class: 'plain', style: 'margin-top:6px'}, ...page.images.examples.map(src => h('li', {}, h('code', {text: src})))) : null)

  const types = Object.entries(page.schema.types)
  const schemaBody = h('div', {},
    types.length ? h('div', {class: 'chips'}, ...types.map(([name, count]) => chip(name + (count > 1 ? ' ×' + count : '')))) : h('p', {class: 'sub', text: page.schema.blocks ? 'JSON-LD found but no types detected.' : 'No JSON-LD blocks.'}),
    page.schema.invalid.length ? h('p', {class: 'note', style: 'color:var(--err)', text: 'Malformed block(s): ' + page.schema.invalid.join(', ')}) : null)

  const hreflangBody = page.hreflang.length
    ? h('ul', {class: 'plain'}, ...page.hreflang.map(item => h('li', {}, h('strong', {text: item.lang + ' '}), h('code', {text: item.href}))))
    : h('p', {class: 'sub', text: 'No hreflang tags.'})

  const words = h('div', {},
    h('div', {class: 'pills'}, h('span', {class: 'pill', text: page.text.words.toLocaleString() + ' words'}), h('span', {class: 'pill', text: '~' + Math.max(1, Math.round(page.text.words / 200)) + ' min read'})),
    page.text.topWords.length ? h('div', {class: 'chips'}, ...page.text.topWords.map(([word, count]) => chip(word + ' ' + count))) : null)

  view.replaceChildren(h('div', {class: 'card'},
    fold('Headings (' + page.headingTotal + ')', true, headingList),
    fold('Images and alt text', false, imageBody),
    fold('Structured data', false, schemaBody),
    fold('Language versions (hreflang)', false, hreflangBody),
    fold('Text and top words', false, words)))
}

/* ---------- links ---------- */
async function refreshPermission() {
  try { state.hasExternal = await chrome.permissions.contains({origins: externalOrigins}) } catch { state.hasExternal = false }
}

async function checkLinks() {
  if (state.checking || !state.page) return
  state.checking = true
  await refreshPermission()
  const internal = state.page.links.filter(link => link.internal).slice(0, 200)
  const external = state.hasExternal ? state.page.links.filter(link => !link.internal).slice(0, 100) : []
  const targets = [...internal, ...external]
  renderLinks()
  const size = 24
  try {
    for (let i = 0; i < targets.length; i += size) {
      const batch = targets.slice(i, i + size)
      const urls = batch.map(link => link.href)
      let results
      if (batch.every(link => link.internal)) {
        const [out] = await chrome.scripting.executeScript({target: {tabId: state.tabId}, func: checkBatch, args: [urls]})
        results = out.result
      } else {
        const inPage = batch.filter(link => link.internal).map(link => link.href)
        const outside = batch.filter(link => !link.internal).map(link => link.href)
        results = {}
        if (inPage.length) Object.assign(results, (await chrome.scripting.executeScript({target: {tabId: state.tabId}, func: checkBatch, args: [inPage]}))[0].result)
        if (outside.length) Object.assign(results, await checkBatch(outside))
      }
      Object.assign(state.linkResults, results)
      say('Checked ' + Math.min(i + size, targets.length) + ' of ' + targets.length + ' links…')
      renderLinks()
    }
    say('Link check finished.')
  } catch {
    say('Could not finish the link check. Try again.')
  } finally {
    state.checking = false
    renderLinks()
    updateBadges()
  }
}

function renderLinks() {
  const {page} = state
  const view = byId('view-links')
  const totals = page.linkTotals
  const summary = linkSummary(page.links, state.linkResults)
  const filter = settings.linkFilter
  const problem = link => ['error', 'warn'].includes(classify(state.linkResults[link.href]).level)
  const shown = page.links.filter(link => filter === 'all' || (filter === 'internal' && link.internal) || (filter === 'external' && !link.internal) || (filter === 'problems' && problem(link)) || (filter === 'nofollow' && link.nofollow))

  const checkButton = h('button', {type: 'button', class: 'primary', text: state.checking ? 'Checking…' : summary.checked ? 'Check again' : 'Check link status', onclick: checkLinks})
  checkButton.disabled = state.checking
  const actions = h('div', {class: 'actions'}, checkButton)
  if (!state.hasExternal) {
    actions.append(h('button', {type: 'button', class: 'small', text: 'Also check external links', title: 'Needs permission to contact other sites', onclick: async () => {
      try {
        const granted = await chrome.permissions.request({origins: externalOrigins})
        await refreshPermission()
        say(granted ? 'Permission granted. Run the check again.' : 'Permission was not granted.')
        renderLinks()
      } catch { say('Could not request permission here.') }
    }}))
  }

  const filters = h('div', {class: 'filters', role: 'group', 'aria-label': 'Filter links'}, ...[
    ['all', 'All ' + page.links.length], ['internal', 'Internal ' + page.links.filter(link => link.internal).length],
    ['external', 'External ' + page.links.filter(link => !link.internal).length], ['nofollow', 'Nofollow ' + page.links.filter(link => link.nofollow).length],
    ['problems', 'Problems ' + (summary.error + summary.warn)]
  ].map(([value, label]) => h('button', {type: 'button', class: 'small', 'aria-pressed': String(filter === value), text: label, onclick: () => { settings.linkFilter = value; saveSettings(); renderLinks() }})))

  const rows = shown.slice(0, 300).map(link => {
    const result = state.linkResults[link.href]
    const verdict = classify(result)
    const meta = [link.internal ? 'internal' : 'external', link.nofollow ? 'nofollow' : '', link.sponsored ? 'sponsored' : '', link.text ? '“' + link.text + '”' : 'no anchor text',
      link.count > 1 ? '×' + link.count : '', result?.finalUrl ? '→ ' + result.finalUrl : ''].filter(Boolean).join(' · ')
    return h('div', {class: 'link'}, h('span', {class: 'status-badge ' + verdict.level, text: verdict.label}),
      h('div', {}, h('div', {class: 'u', text: link.href}), h('div', {class: 'm', text: meta})))
  })

  const stagingNote = page.stagingHosts.length ? h('p', {class: 'note', style: 'color:var(--warn)', text: 'Links to staging or temporary hosts: ' + page.stagingHosts.join(', ')}) : null
  view.replaceChildren(h('div', {class: 'card'},
    h('h2', {text: 'Link audit'}),
    h('div', {class: 'pills'},
      h('span', {class: 'pill', text: totals.internal + ' internal'}), h('span', {class: 'pill', text: totals.external + ' external'}),
      h('span', {class: 'pill', text: totals.nofollow + ' nofollow'}),
      totals.emptyText ? h('span', {class: 'pill warn', text: totals.emptyText + ' without text'}) : null,
      totals.placeholders ? h('span', {class: 'pill', text: totals.placeholders + ' placeholder (#)'}) : null),
    summary.checked ? h('div', {class: 'pills', style: 'margin-top:6px'}, h('span', {class: 'pill ok', text: summary.ok + ' OK'}), h('span', {class: 'pill warn', text: summary.warn + ' redirect/timeout'}), h('span', {class: 'pill err', text: summary.error + ' broken'})) : null,
    stagingNote, filters, actions,
    rows.length ? h('div', {}, ...rows) : h('p', {class: 'sub', text: 'No links in this filter.'}),
    h('p', {class: 'note', text: 'Checks run from this browser. Internal links are checked first; external links need extra permission. Sites that block bots may report 403.'})))
}

/* ---------- pixels ---------- */
function renderPixels() {
  const {pixels} = state
  const view = byId('view-pixels')
  const cards = []
  cards.push(h('div', {class: 'card'}, h('h2', {text: 'Tracking health'}), findingList(pixels.findings, 'Nothing suspicious found.'),
    h('p', {class: 'note', text: 'Events shown are the ones this page has already sent since it loaded. After you click Add to Cart or open checkout, reopen Metapulse to see the new events.'})))

  const checklist = (title, items, kind) => items ? h('div', {class: 'card'}, h('h2', {text: title}),
    h('div', {class: 'chips'}, ...items.map(item => chip((item.seen ? '✓ ' : '') + item.name, item.seen ? 'on' : 'off'))),
    h('p', {class: 'note', text: kind === 'meta' ? 'Green means the event has fired on this page since load.' : 'Green means seen in network hits or the dataLayer.'})) : null
  cards.push(checklist('Meta commerce events', pixels.checklists.meta, 'meta'), checklist('GA4 commerce events', pixels.checklists.ga4, 'ga4'))

  for (const item of pixels.trackers) {
    const card = h('div', {class: 'card tracker'}, h('h2', {text: item.name}))
    if (item.ids.length) {
      card.append(h('div', {class: 'ids'}, ...item.ids.map(entry => h('button', {
        type: 'button', class: 'chip btn', title: 'Seen via ' + entry.sources.join(', ') + '. Click to copy.', text: entry.id, onclick: () => copyText(entry.id, 'ID copied.')
      }))))
      card.append(h('p', {class: 'sub', text: 'Found in: ' + Array.from(new Set(item.ids.flatMap(entry => entry.sources))).join(', ')}))
    } else {
      card.append(h('p', {class: 'sub', text: item.scriptSeen ? 'Script is loaded but no ID was found.' : 'Detected, no ID found.'}))
    }
    for (const event of item.events) {
      const params = [event.params.value ? 'value ' + event.params.value + (event.params.currency ? ' ' + event.params.currency : '') : '', event.params.numItems ? event.params.numItems + ' item(s)' : '',
        event.params.contentIds ? 'ids ' + event.params.contentIds : '', event.params.transaction ? 'transaction ' + event.params.transaction : '',
        event.params.eventId ? 'event_id ' + event.params.eventId : '', item.ids.length > 1 && event.pixelId ? 'pixel ' + event.pixelId : ''].filter(Boolean).join(' · ')
      card.append(h('div', {class: 'ev'}, h('div', {}, h('div', {class: 'n', text: event.name}), params ? h('div', {class: 'p', text: params}) : null),
        h('div', {class: 'c' + (event.name === 'PageView' && event.count > 1 ? ' warn' : ''), text: (event.count > 1 ? '×' + event.count + ' · ' : '') + '+' + (event.t / 1000).toFixed(1) + 's'})))
    }
    if (item.notes.length) card.append(h('p', {class: 'note', text: item.notes.join(' · ')}))
    cards.push(card)
  }

  if (pixels.dataLayer.length) {
    cards.push(h('div', {class: 'card'}, fold('dataLayer (last ' + pixels.dataLayer.length + ')', false,
      h('ul', {class: 'plain'}, ...pixels.dataLayer.slice(-20).map(item => h('li', {}, h('strong', {text: item.label}), item.detail ? ' · ' + item.detail : ''))))))
  }
  view.replaceChildren(...cards.filter(Boolean))
}

/* ---------- tabs, badges, theme ---------- */
function updateBadges() {
  const set = (name, count, className) => {
    const badge = byId('tab-' + name).querySelector('.badge')
    badge.hidden = !count
    badge.textContent = count || ''
    badge.className = 'badge' + (className ? ' ' + className : '')
  }
  if (!state.page) return
  const summary = linkSummary(state.page.links, state.linkResults)
  set('links', summary.error || (state.page.stagingHosts.length ? 1 : 0), 'err')
  const pixelFindings = state.pixels.findings.filter(item => item.level !== 'info').length
  set('pixels', pixelFindings || state.pixels.trackers.length, pixelFindings ? '' : 'ok')
  const overview = state.analysis.findings.filter(item => item.level !== 'info').length
  set('overview', overview, state.analysis.findings.some(item => item.level === 'error') ? 'err' : '')
}

function selectTab(name, focus = false) {
  say('')
  for (const tab of tabs) {
    const selected = tab === name
    const button = byId('tab-' + tab)
    button.setAttribute('aria-selected', String(selected))
    button.tabIndex = selected ? 0 : -1
    byId('view-' + tab).hidden = !selected
    if (selected && focus) button.focus()
  }
  settings.tab = name
  saveSettings()
}

function applyTheme() {
  document.documentElement.dataset.theme = settings.theme
  setIcon(byId('theme'), {auto: 'auto', light: 'sun', dark: 'moon'}[settings.theme])
  byId('theme').title = 'Theme: ' + settings.theme
}

for (const tab of tabs) {
  byId('tab-' + tab).addEventListener('click', () => selectTab(tab))
  byId('tab-' + tab).addEventListener('keydown', event => {
    const step = {ArrowRight: 1, ArrowLeft: -1}[event.key]
    if (!step) return
    event.preventDefault()
    selectTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length], true)
  })
}

byId('theme').addEventListener('click', () => {
  const order = ['auto', 'light', 'dark']
  settings.theme = order[(order.indexOf(settings.theme) + 1) % order.length]
  applyTheme()
  saveSettings()
})

const menu = byId('export-menu')
const exportButton = byId('export')
const closeMenu = () => { menu.hidden = true; exportButton.setAttribute('aria-expanded', 'false') }
exportButton.addEventListener('click', event => {
  event.stopPropagation()
  menu.hidden = !menu.hidden
  exportButton.setAttribute('aria-expanded', String(!menu.hidden))
})
document.addEventListener('click', closeMenu)
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu() })

menu.addEventListener('click', event => {
  const kind = event.target.closest('[data-export]')?.dataset.export
  closeMenu()
  if (!kind) return
  if (!state.page) { say('Nothing to export yet. Open a normal web page first.'); return }
  const data = {page: state.page, analysis: state.analysis, pixels: state.pixels, linkResults: state.linkResults}
  const stamp = state.page.host.replace(/[^a-z0-9.-]/gi, '_')
  if (kind === 'markdown') copyText(markdown(data), 'Report copied as Markdown.')
  else if (kind === 'client') copyText(clientSummary(data), 'Client summary copied.')
  else if (kind === 'json') { download('metapulse-' + stamp + '.json', json(data), 'application/json'); say('JSON downloaded.') }
  else if (kind === 'csv') { download('metapulse-links-' + stamp + '.csv', linksCsv(state.page, state.linkResults), 'text/csv'); say('Links CSV downloaded.') }
})

/* ---------- scan ---------- */
function showUnsupported() {
  byId('host').textContent = 'This tab can’t be read'
  state.page = null
  for (const tab of tabs) {
    emptyState(byId('view-' + tab), 'Open a regular web page',
      'Metapulse works on http and https pages. Browser pages, the Web Store and PDFs are off limits.')
  }
}

async function scan() {
  const rescan = byId('rescan')
  rescan.classList.add('spin')
  rescan.disabled = true
  say('')
  try {
    let tab
    try { [tab] = await chrome.tabs.query({active: true, currentWindow: true}) } catch { /* handled below */ }
    if (!tab?.id || !/^https?:/i.test(tab.url ?? '')) return showUnsupported()
    state.tabId = tab.id
    const run = (files, world) => chrome.scripting.executeScript({target: {tabId: tab.id}, files, ...(world ? {world} : {})})
    let results
    try {
      results = await Promise.all([run(['scan.js']), run(['scan-pixels.js']), run(['scan-main.js'], 'MAIN').catch(() => null)])
    } catch {
      return showUnsupported()
    }
    const page = results[0]?.[0]?.result
    const rawPixels = results[1]?.[0]?.result
    if (!page || !rawPixels) return showUnsupported()
    const title = page.titles.find(Boolean) ?? ''
    state.page = page
    state.analysis = analyze(page, {titlePx: title ? measure(title, 'title') : 0})
    state.pixels = analyzePixels(rawPixels, results[2]?.[0]?.result ?? {})
    state.linkResults = {}
    byId('host').textContent = page.host
    await refreshPermission()
    renderOverview()
    renderPreview()
    renderContent()
    renderLinks()
    renderPixels()
    updateBadges()
  } finally {
    rescan.classList.remove('spin')
    rescan.disabled = false
  }
}

byId('rescan').addEventListener('click', scan)
setIcon(byId('rescan'), 'refresh')
setIcon(byId('export'), 'export')
setIcon(byId('theme'), 'auto')

await loadSettings()
applyTheme()
selectTab(tabs.includes(settings.tab) ? settings.tab : 'overview')
await scan()
