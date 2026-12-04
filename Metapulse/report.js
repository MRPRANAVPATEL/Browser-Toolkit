import {getFindings, report} from './review.js'

function contentRows(page, pixel, network, linkAudit) {
  const rows = [['Page', 'URL', page.url]]
  for (const [label, items] of [
    ['Title', page.titles],
    ['Meta description', page.descriptions],
    ['Canonical', page.canonicals.map(item => item.url || item.raw)],
    ['Robots meta', page.robots.map(item => item.key + ': ' + item.value)]
  ]) for (const value of items.length ? items : ['(missing)']) rows.push(['Metadata', label, value || '(empty)'])
  rows.push(['Language', 'HTML lang', page.language || '(missing)'])
  for (const item of page.alternates) rows.push(['Hreflang', item.language, item.url || item.rawUrl])
  for (const item of page.headings) rows.push(['Headings', 'H' + item.level, item.text])
  rows.push(['Images', 'Total', page.images.total], ['Images', 'Missing alt', page.images.missing], ['Images', 'Empty alt', page.images.empty])
  for (const item of page.images.examples) rows.push(['Images', 'Missing alt example', item])
  for (const [type, count] of Object.entries(page.schema.types)) rows.push(['JSON-LD', type, count])
  for (const key of ['title', 'description', 'image']) {
    if (page.openGraph[key]) rows.push(['Open Graph', key, page.openGraph[key]])
    if (page.xCard[key]) rows.push(['X card', key, page.xCard[key]])
  }
  for (const note of getFindings(page, network, linkAudit)) rows.push(['Findings', 'Check', note])
  if (network?.header) {
    rows.push(['Indexing', 'X-Robots-Tag re-check', network.header.xRobots || network.header.result + (network.header.result === 'OK' ? ' · Header absent' : '')])
    rows.push(['Indexing', 'robots.txt', network.robots.result + ' · ' + network.robots.url])
    for (const s of network.sitemaps) rows.push(['Sitemap', s.status ?? s.result, s.url + ' · ' + s.result])
  } else rows.push(['Indexing', 'Network status', 'Not run'])
  const status = new Map((linkAudit?.results || []).map(item => [item.url, item]))
  for (const link of page.links) {
    const url = new URL(link.url)
    url.hash = ''
    const checked = status.get(url.href)
    const labels = [link.nofollow ? 'nofollow' : '', checked?.result || 'Unchecked', checked?.status || ''].filter(Boolean).join(' · ')
    rows.push(['Links', labels, link.url])
  }
  if (!pixel) rows.push(['Pixel Check', 'Snapshot', 'Unavailable'])
  else if (!pixel.tags.length) rows.push(['Pixel Check', 'Snapshot', 'No supported tags detected'])
  for (const tag of pixel?.tags || []) rows.push(['Tracking tags', tag.platform, (tag.ids.join(', ') || '(ID not visible)') + ' · ' + tag.evidence.join(', ')])
  for (const event of pixel?.events || []) rows.push(['Tracking events', [event.platform, event.id, event.source].filter(Boolean).join(' · '), event.name + ' × ' + event.count])
  return rows
}

export function copySummary(page, pixel, network, linkAudit) {
  const notes = getFindings(page, network, linkAudit)
  const output = report(page, notes).replace('MetaLens ·', 'Metapulse ·')
  const tags = pixel?.tags.map(tag => tag.platform + (tag.ids.length ? ' (' + tag.ids.join(', ') + ')' : '')) || []
  const header = network?.header
  const links = linkAudit?.results || []
  return [
    output,
    '',
    'Tracking tags: ' + (tags.join(', ') || (pixel ? 'none detected' : 'unavailable')),
    'Tracking event rows: ' + (pixel?.events.length ?? 'unavailable'),
    'Header check: ' + (header ? header.xRobots || header.result : 'not run'),
    'Links checked: ' + links.length
  ].join('\n')
}

function markdownCell(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replace(/[\\|*_`[\]]/g, char => '\\' + char).replace(/[\r\n]+/g, ' ')
}

export function toMarkdown(page, pixel, network, linkAudit) {
  const rows = contentRows(page, pixel, network, linkAudit)
  const sectionNames = [...new Set(rows.map(row => row[0]))]
  const title = ['# Metapulse audit', '', markdownCell(page.url), '']
  for (const name of sectionNames) {
    title.push('## ' + name, '', '| Check | Result |', '| --- | --- |')
    for (const row of rows.filter(row => row[0] === name)) {
      title.push('| ' + markdownCell(row[1]) + ' | ' + markdownCell(row[2]) + ' |')
    }
    title.push('')
  }
  return title.join('\n')
}

export function toCsv(page, pixel, network, linkAudit) {
  const rows = [['Section', 'Check', 'Result'], ...contentRows(page, pixel, network, linkAudit)]
  return '\uFEFF' + rows.map(row => row.map(value => {
    const text = String(value)
    const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(text) ? "'" + text : text
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(',')).join('\r\n') + '\r\n'
}
