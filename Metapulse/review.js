export function analyze(page) {
  const notes = []
  for (const [label, values] of [
    ['Title tag', page.titles],
    ['Meta description', page.descriptions],
    ['Canonical tag', page.canonicals.map(item => item.raw)]
  ]) {
    if (!values.length) notes.push(label + ' is missing.')
    else if (!values.some(Boolean)) notes.push(label + ' has no value.')
    if (values.length > 1) notes.push('Found ' + values.length + ' instances of: ' + label.toLowerCase() + '.')
  }

  const canonical = page.canonicals.find(item => item.url)?.url || ''
  if (page.canonicals.some(item => item.raw && !item.url)) notes.push('A canonical tag has an invalid web URL.')
  if (canonical && new URL(canonical).hostname !== new URL(page.url).hostname) {
    notes.push('Canonical hostname differs from the current page.')
  }
  for (const {key, value} of page.robots) {
    if (/(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(value)) {
      notes.push(key + ' declares ' + value + '.')
    }
  }
  if (page.h1Total === 0) notes.push('No H1 heading found.')
  if (page.h1Total > 1) notes.push('Found ' + page.h1Total + ' H1 headings.')
  if (page.images.missing) notes.push(page.images.missing + ' image(s) missing an alt attribute.')
  if (page.schema.invalid.length) notes.push('Malformed JSON-LD in block(s): ' + page.schema.invalid.join(', ') + '.')
  return notes
}

export function report(page, notes) {
  const values = items => items.map(item => item || '(empty)').join(' | ') || '(missing)'
  const schemaTypes = Object.entries(page.schema.types).map(([type, count]) => type + ' × ' + count)
  return [
    'MetaLens · Page SEO summary',
    page.url,
    '',
    'Title: ' + values(page.titles),
    'Meta description: ' + values(page.descriptions),
    'Canonical: ' + values(page.canonicals.map(item => item.url || item.raw)),
    'Robots meta: ' + values(page.robots.map(item => item.key + ': ' + (item.value || '(empty)'))),
    'Headings: ' + page.headingTotal + ' total, ' + page.h1Total + ' H1',
    'Images: ' + page.images.total + ' total, ' + page.images.missing + ' missing alt, ' + page.images.empty + ' empty alt',
    'Open Graph title: ' + (page.openGraph.title || '(missing)'),
    'X card: ' + (page.xCard.card || '(missing)'),
    'JSON-LD types: ' + (schemaTypes.join(', ') || '(none)'),
    '',
    ...(notes.length ? ['Findings', ...notes.map(note => '- ' + note)] : ['No findings from these checks.'])
  ].join('\n')
}

export const titleGuide = 60
export const descriptionGuide = 160

export function languageFindings(page) {
  const notes = []
  function valid(language) {
    try { return Intl.getCanonicalLocales(language).length > 0 } catch { return false }
  }
  if (!page.language) notes.push('The HTML lang attribute is missing.')
  else if (!valid(page.language)) notes.push('The HTML lang value is invalid.')
  const seen = new Set()
  for (const {language, url, rawUrl} of page.alternates) {
    const code = language.toLowerCase()
    if (code !== 'x-default' && !valid(language)) {
      notes.push('Invalid or empty hreflang: ' + (language || '(empty)') + '.')
    }
    if (seen.has(code)) notes.push('Duplicate hreflang: ' + (language || '(empty)') + '.')
    seen.add(code)
    if (!url) notes.push('No valid alternate URL for ' + (language || '(empty)') + '.')
    else if (!/^https?:\/\//i.test(rawUrl)) notes.push('Use an absolute URL for hreflang ' + (language || '(empty)') + '.')
  }
  return notes
}

export function getFindings(page, network, linkAudit) {
  const notes = [...analyze(page), ...languageFindings(page)]
  if (page.titles.some(title => Array.from(title).length > titleGuide)) {
    notes.push('Title exceeds the 60-character preview guide.')
  }
  if (page.descriptions.some(text => Array.from(text).length > descriptionGuide)) {
    notes.push('Meta description exceeds the 160-character preview guide.')
  }
  if (network?.header?.xRobots && /(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/i.test(network.header.xRobots)) {
    notes.push('The X-Robots-Tag re-check found an indexing restriction.')
  }
  const errors = (linkAudit?.results || []).filter(item => item.result === 'HTTP error').length
  if (errors) notes.push(errors + ' checked link(s) returned an HTTP error.')
  return notes
}
