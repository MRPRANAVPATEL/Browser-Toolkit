import {score} from './review.js'
import {classify, linkSummary} from './links.js'

const label = level => ({error: 'ERROR', warn: 'WARN', info: 'INFO', ok: 'OK'})[level]
const first = items => items.find(Boolean) ?? ''
const dash = text => text || '(missing)'
const eventLine = event => event.name + (event.count > 1 ? ' ×' + event.count : '') +
  (event.params?.value ? ' (' + event.params.value + (event.params.currency ? ' ' + event.params.currency : '') + ')' : '')

export function markdown({page, analysis, pixels, linkResults = {}}) {
  const result = score(analysis.findings)
  const lines = [
    '# Metapulse report', '', '**' + page.url + '**', '', 'SEO health: **' + result.value + '/100** (' + result.label + ')', '',
    '## Key tags', '',
    '- Title: ' + dash(first(page.titles)),
    '- Meta description: ' + dash(first(page.descriptions)),
    '- Canonical: ' + dash(first(page.canonicals.map(item => item.url || item.raw))),
    '- Robots meta: ' + (page.robots.map(item => item.key + ': ' + item.value).join(' | ') || '(none)'),
    '- Language: ' + dash(page.lang),
    '- Headings: ' + page.headingTotal + ' total, ' + page.h1Total + ' H1',
    '- Images: ' + page.images.total + ' total, ' + page.images.missing + ' missing alt',
    '- Words: ' + page.text.words,
    '- Links: ' + page.linkTotals.internal + ' internal, ' + page.linkTotals.external + ' external, ' + page.linkTotals.nofollow + ' nofollow',
    '- Structured data: ' + (Object.keys(page.schema.types).join(', ') || '(none)'), '',
    '## Findings', ''
  ]
  lines.push(...(analysis.findings.length ? analysis.findings.map(item => '- **' + label(item.level) + '** ' + item.text) : ['- No issues found.']))
  const summary = linkSummary(page.links, linkResults)
  if (summary.checked) {
    lines.push('', '## Link check', '', summary.checked + ' checked: ' + summary.ok + ' OK, ' + summary.warn + ' redirects or timeouts, ' + summary.error + ' broken.')
    for (const link of page.links) {
      const state = classify(linkResults[link.href])
      if (state.level === 'error' || state.level === 'warn') lines.push('- ' + state.label + ' ' + link.href + (linkResults[link.href]?.finalUrl ? ' → ' + linkResults[link.href].finalUrl : ''))
    }
  }
  lines.push('', '## Tracking', '')
  if (!pixels.trackers.length) lines.push('- No tracking pixels detected.')
  for (const item of pixels.trackers) {
    lines.push('- **' + item.name + '**' + (item.ids.length ? ': ' + item.ids.map(entry => entry.id).join(', ') : ''))
    if (item.events.length) lines.push('  - Events seen: ' + item.events.map(eventLine).join(', '))
  }
  for (const item of pixels.findings) lines.push('- **' + label(item.level) + '** ' + item.text)
  return lines.join('\n')
}

export function clientSummary({page, analysis, pixels}) {
  const result = score(analysis.findings)
  const needs = analysis.findings.filter(item => item.level !== 'info').map(item => item.text)
  const lines = [
    'Website check for ' + page.host + ' (' + new Date().toLocaleDateString(undefined, {day: 'numeric', month: 'long', year: 'numeric'}) + ')', '',
    'Overall SEO health of this page: ' + result.value + ' out of 100 (' + result.label.toLowerCase() + ').', '',
    'What looks good:', ...(analysis.passes.length ? analysis.passes.slice(0, 8).map(text => '- ' + text) : ['- Nothing to highlight yet.']), '',
    'What needs attention:', ...(needs.length ? needs.map(text => '- ' + text) : ['- Nothing urgent.']), '', 'Tracking on this page:'
  ]
  if (!pixels.trackers.length) lines.push('- No marketing or analytics tracking was detected.')
  for (const item of pixels.trackers) {
    const ids = item.ids.map(entry => entry.id).join(', ')
    const events = item.events.length ? ' Seen: ' + item.events.map(event => event.name).join(', ') + '.' : ''
    lines.push('- ' + item.name + (ids ? ' (' + ids + ')' : '') + ' is installed.' + events)
  }
  for (const item of pixels.findings.filter(entry => entry.level === 'warn')) lines.push('- Please review: ' + item.text)
  return lines.join('\n')
}

export function json({page, analysis, pixels, linkResults = {}}) {
  return JSON.stringify({generatedAt: new Date().toISOString(), score: score(analysis.findings), page, findings: analysis.findings, passes: analysis.passes, pixels, linkResults}, null, 2)
}

export function linksCsv(page, linkResults) {
  const cell = value => '"' + String(value ?? '').replace(/"/g, '""') + '"'
  const rows = [['url', 'type', 'anchor text', 'status', 'redirected to', 'nofollow', 'times linked']]
  for (const link of page.links) {
    const result = linkResults[link.href]
    rows.push([link.href, link.internal ? 'internal' : 'external', link.text, result ? (result.status || result.error) : '', result?.finalUrl ?? '', link.nofollow ? 'yes' : '', link.count])
  }
  return rows.map(row => row.map(cell).join(',')).join('\n')
}
