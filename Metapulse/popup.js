import {auditPage} from './network.js'
import {descriptionGuide, getFindings, titleGuide} from './review.js'
import {copySummary, toCsv, toMarkdown} from './report.js'

const byId = id => document.getElementById(id)
const scanButton = byId('scan')
const status = byId('status')
const tabs = [...document.querySelectorAll('.tab')]
const theme = byId('theme')
const linkFilter = byId('link-filter')

let page
let pixel
let tabId
let network
let linkAudit
let revision = 0

function node(tag, text = '', className = '') {
  const element = document.createElement(tag)
  element.textContent = text
  if (className) element.className = className
  return element
}

function action(text, callback, className = '') {
  const button = node('button', text, className)
  button.type = 'button'
  button.addEventListener('click', callback)
  return button
}

function list(values) {
  const items = node('ul')
  for (const value of values) items.append(node('li', value))
  return items
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value)
    status.textContent = 'Copied to clipboard.'
  } catch {
    status.textContent = 'Clipboard unavailable.'
  }
}

function section(id, title) {
  const root = byId(id)
  root.querySelector('summary').textContent = title
  const body = root.querySelector('.details-body')
  body.replaceChildren()
  return body
}

function field(label, values, guide) {
  const card = node('div', '', 'card')
  const heading = node('div', '', 'pair')
  heading.append(node('h2', label))
  if (values.some(Boolean)) {
    const copy = action('Copy', () => copyText(values.join('\n')), 'small')
    copy.setAttribute('aria-label', 'Copy ' + label)
    heading.append(copy)
  }
  card.append(heading)
  for (const value of values.length ? values : ['']) {
    card.append(node('p', value || (values.length ? '(empty)' : 'Not set')))
    if (guide && value) {
      const length = Array.from(value).length
      card.append(node('p', length + ' characters' + (length > guide ? ' · Above ' + guide + '-character guide' : ''), 'muted'))
    }
  }
  return card
}

function searchPreview() {
  const card = node('div', '', 'card')
  const url = new URL(page.url)
  const shorten = (value, limit) => Array.from(value).length > limit ? Array.from(value).slice(0, limit).join('') + '…' : value
  card.append(
    node('h2', 'Search result preview'),
    node('p', url.hostname + (url.pathname === '/' ? '' : ' › ' + url.pathname.slice(1).replaceAll('/', ' › ')), 'muted'),
    node('p', shorten(page.titles.find(Boolean) || 'Page title missing', titleGuide), 'preview-title'),
    node('p', shorten(page.descriptions.find(Boolean) || 'Meta description missing', descriptionGuide)),
    node('p', 'Approximate preview. Character counts are guides.', 'preview-label')
  )
  return card
}

async function jump(item) {
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId},
      args: [page.url, item.index, item.level, item.text],
      func: (url, index, level, text) => {
        if (location.href !== url) return false
        const heading = document.querySelectorAll('h1,h2,h3,h4,h5,h6')[index]
        if (!heading || Number(heading.localName[1]) !== level) return false
        if (heading.textContent.replace(/\s+/g, ' ').trim().slice(0, 250) !== text) return false
        heading.scrollIntoView({block: 'center'})
        heading.animate([{outline: '3px solid #6855e4'}, {outline: '3px solid transparent'}], {duration: 1600})
        return true
      }
    })
    if (frame?.result) window.close()
    else status.textContent = 'Heading changed. Rescan the page.'
  } catch { status.textContent = 'Could not jump to this heading. Rescan the page.' }
}

function socialCard(label, item, fallback = {}) {
  const card = node('div', '', 'social-card')
  card.append(node('h3', label))
  const image = item.image || fallback.image
  if (image) {
    const thumb = node('img')
    thumb.alt = ''
    thumb.loading = 'lazy'
    thumb.referrerPolicy = 'no-referrer'
    thumb.addEventListener('error', () => thumb.replaceWith(node('p', 'Image preview unavailable.', 'muted')))
    thumb.src = image
    card.append(thumb)
  }
  card.append(node('p', item.title || fallback.title || 'Title not set'))
  if (item.description || fallback.description) card.append(node('p', item.description || fallback.description, 'muted'))
  if (item.card) card.append(node('p', 'Card type · ' + item.card, 'muted'))
  return card
}

function renderOverview() {
  byId('snapshot').replaceChildren(
    searchPreview(),
    field('Title', page.titles, titleGuide),
    field('Meta description', page.descriptions, descriptionGuide),
    field('Canonical', page.canonicals.map(item => item.url || item.raw)),
    field('Robots meta', page.robots.map(item => item.key + ': ' + (item.value || '(empty)')))
  )
  const headings = section('headings', 'Headings · ' + page.headingTotal + ' total · ' + page.h1Total + ' H1')
  for (const item of page.headings) {
    const button = action('H' + item.level + ' · ' + (item.text || '(empty)'), () => jump(item), 'heading')
    button.style.paddingInlineStart = 6 + (item.level - 1) * 8 + 'px'
    headings.append(button)
  }
  if (!page.headings.length) headings.append(node('p', 'No headings found.', 'muted'))
  if (page.headingTotal > page.headings.length) headings.append(node('p', 'Showing the first 250 headings.', 'muted'))
  section('social', 'Social previews').append(
    node('p', 'Approximate previews from this page’s tags.', 'muted'),
    socialCard('Open Graph', page.openGraph),
    socialCard('X card', page.xCard, page.openGraph)
  )
  const images = section('images', 'Image alt text · ' + page.images.missing + ' missing')
  images.append(node('p', page.images.total + ' images · ' + page.images.missing + ' missing alt · ' + page.images.empty + ' empty alt'))
  if (page.images.examples.length) images.append(list(page.images.examples))
  if (page.images.missing > page.images.examples.length) images.append(node('p', 'Showing the first 30 missing alt examples.', 'muted'))
  const schema = section('schema', 'Structured data · ' + page.schema.blocks + ' JSON-LD blocks')
  const types = Object.entries(page.schema.types).map(([type, count]) => type + ' × ' + count)
  schema.append(types.length ? list(types) : node('p', 'No JSON-LD types found.', 'muted'))
  if (page.schema.invalid.length) schema.append(node('p', 'Malformed JSON in block(s): ' + page.schema.invalid.join(', ')))
}

function renderFindings() {
  const findings = byId('findings')
  const notes = getFindings(page, network, linkAudit)
  findings.classList.toggle('marks', Boolean(notes.length))
  findings.replaceChildren(node('h2', 'Findings' + (notes.length ? ' · ' + notes.length : '')),
    notes.length ? list(notes) : node('p', 'No findings from these checks.', 'muted'))
}

function auditRow(title, description) {
  const row = node('div', '', 'audit-row')
  row.append(node('p', title), node('p', description, 'muted'))
  return row
}

function outcome(item) {
  return item.result + (item.status ? ' · HTTP ' + item.status : '')
}

function renderSiteAudit() {
  const result = byId('site-results')
  result.replaceChildren()
  if (!network) return
  const header = network.header
  result.append(auditRow('X-Robots-Tag · ' + outcome(header),
    header.xRobots || (header.result === 'OK' ? 'Header absent on the re-check.' : 'Header could not be checked.')))
  result.append(auditRow('robots.txt · ' + outcome(network.robots), network.robots.url))
  if (network.robots.rules.length) result.append(list(network.robots.rules))
  for (const item of network.sitemaps) result.append(auditRow('Sitemap · ' + outcome(item), item.url))
  if (network.sitemapCount > network.sitemaps.length) result.append(node('p', 'Showing the first five declared sitemaps.', 'muted'))
}

function renderLinks() {
  const result = byId('link-results')
  const all = linkAudit?.results || []
  const lookups = new Map(all.map(item => [item.url, item]))
  const nofollow = page.links.filter(link => link.nofollow).length
  byId('link-summary').textContent = page.links.length + ' links listed · ' + nofollow + ' nofollow · ' + all.length + ' checked. Network checks cover public same-site links without query strings.'
  linkFilter.hidden = !page.links.length
  result.replaceChildren()
  let count = 0
  for (const link of page.links) {
    const url = new URL(link.url)
    url.hash = ''
    const checked = lookups.get(url.href)
    if (linkFilter.value === 'nofollow' && !link.nofollow) continue
    if (linkFilter.value === 'errors' && !['HTTP error', 'Redirect'].includes(checked?.result)) continue
    const labels = [checked ? outcome(checked) : 'Unchecked', link.nofollow ? 'nofollow' : ''].filter(Boolean)
    result.append(auditRow((link.label ? link.label + ' · ' : '') + labels.join(' · '), link.url))
    count++
  }
  if (!count) result.append(node('p', 'No links match this view.', 'muted'))
}

function renderPixelCheck() {
  const target = byId('pixel-results')
  target.replaceChildren()
  if (!pixel?.tags.length) {
    target.append(node('p', pixel ? 'No supported tags detected in this snapshot.' : 'The tracking snapshot is unavailable.', 'card'))
    return
  }
  for (const item of pixel.tags) {
    const card = node('div', '', 'card')
    card.append(
      node('h2', item.platform),
      node('p', item.ids.join(', ') || 'ID not visible'),
      node('p', item.evidence.join(' · '), 'muted')
    )
    target.append(card)
  }
  if (pixel.events.length) {
    const card = node('div', '', 'card')
    card.append(node('h2', 'Events'))
    for (const event of pixel.events) card.append(auditRow(
      event.name + (event.count > 1 ? ' × ' + event.count : ''),
      [event.source, event.platform, event.id].filter(Boolean).join(' · ')
    ))
    target.append(card)
  }
}

async function runAudit(kind) {
  if (!page) return
  const current = revision
  const isLinks = kind === 'links'
  const button = byId(isLinks ? 'check-links' : 'check-site')
  const label = byId(isLinks ? 'link-progress' : 'site-results')
  button.disabled = true
  label.textContent = isLinks ? 'Checking link responses…' : 'Checking indexing files and headers…'
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId}, func: auditPage, args: [page.url, isLinks ? page.links.map(item => item.url) : [], kind]
    })
    if (revision !== current) return
    if (!frame?.result || frame.result.changed) throw new Error('Page changed')
    if (isLinks) {
      linkAudit = frame.result
      label.textContent = ''
      renderLinks()
    } else {
      network = frame.result
      renderSiteAudit()
    }
    renderFindings()
  } catch {
    if (revision === current) label.textContent = 'This check could not run. Rescan the current page.'
  } finally {
    if (revision === current) button.disabled = false
  }
}

function render() {
  byId('site').textContent = new URL(page.url).hostname
  renderOverview()
  renderFindings()
  const languages = section('languages', 'Language and hreflang · ' + page.alternates.length + ' alternatives')
  languages.append(node('p', 'HTML lang · ' + (page.language || 'Not set')))
  if (page.alternates.length) languages.append(list(page.alternates.map(item => (item.language || '(empty)') + ' · ' + (item.url || item.rawUrl || '(no URL)'))))
  else languages.append(node('p', 'No hreflang alternatives found.', 'muted'))
  renderSiteAudit()
  renderLinks()
  renderPixelCheck()
}

async function scan() {
  const current = ++revision
  scanButton.disabled = true
  byId('content').hidden = true
  byId('site').textContent = ''
  byId('link-progress').textContent = ''
  byId('check-site').disabled = false
  byId('check-links').disabled = false
  status.textContent = 'Reading the current page…'
  page = pixel = network = linkAudit = null
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
    if (tab?.id == null || !/^https?:\/\//i.test(tab.url || '')) throw new Error('Unsupported tab')
    const target = {tabId: tab.id}
    const [seo, tracking] = await Promise.allSettled([
      chrome.scripting.executeScript({target, files: ['scan.js']}),
      chrome.scripting.executeScript({target, world: 'MAIN', files: ['pixels.js']})
    ])
    if (revision !== current) return
    page = seo.value?.[0]?.result
    if (!page) throw new Error('Missing page')
    if (page.url !== tab.url) throw new Error('Page changed')
    pixel = tracking.value?.[0]?.result || null
    tabId = tab.id
    render()
    byId('content').hidden = false
    status.textContent = ''
  } catch {
    if (revision === current) status.textContent = 'Could not inspect this tab. Open a regular webpage and try again.'
  } finally {
    if (revision === current) scanButton.disabled = false
  }
}

function activate(panel) {
  for (const tab of tabs) {
    const selected = tab.dataset.pane === panel
    tab.setAttribute('aria-pressed', String(selected))
    byId(tab.dataset.pane).hidden = !selected
  }
}

function saveSetting(value) {
  chrome.storage.local.set(value).catch(() => {})
}

function download(kind) {
  if (!page) return
  const isCsv = kind === 'csv'
  const content = isCsv ? toCsv(page, pixel, network, linkAudit) : toMarkdown(page, pixel, network, linkAudit)
  const blob = new Blob([content], {type: isCsv ? 'text/csv;charset=utf-8' : 'text/markdown;charset=utf-8'})
  const link = node('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = 'metapulse-' + new URL(page.url).hostname + '.' + (isCsv ? 'csv' : 'md')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  status.textContent = 'Report downloaded.'
}

for (const tab of tabs) tab.addEventListener('click', () => {
  activate(tab.dataset.pane)
  saveSetting({pane: tab.dataset.pane})
})
theme.addEventListener('change', () => {
  document.documentElement.dataset.theme = theme.value
  saveSetting({theme: theme.value})
})
linkFilter.addEventListener('change', () => { if (page) renderLinks() })
scanButton.addEventListener('click', scan)
byId('check-site').addEventListener('click', () => runAudit('site'))
byId('check-links').addEventListener('click', () => runAudit('links'))
byId('copy').addEventListener('click', () => { if (page) copyText(copySummary(page, pixel, network, linkAudit)) })
byId('markdown').addEventListener('click', () => download('markdown'))
byId('csv').addEventListener('click', () => download('csv'))

try {
  const saved = await chrome.storage.local.get(['theme', 'pane'])
  if (['auto', 'light', 'dark'].includes(saved.theme)) {
    theme.value = saved.theme
    document.documentElement.dataset.theme = saved.theme
  }
  if (tabs.some(tab => tab.dataset.pane === saved.pane)) activate(saved.pane)
} catch {
  // The extension can still scan with its default settings.
}
scan()
