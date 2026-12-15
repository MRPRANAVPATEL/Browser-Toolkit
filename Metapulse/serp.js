let context
const font = {title: '20px Arial, sans-serif', description: '14px Arial, sans-serif'}

export function measure(text, kind = 'title') {
  context ??= document.createElement('canvas').getContext('2d')
  context.font = font[kind]
  return context.measureText(text).width
}

function fit(text, kind, width) {
  if (measure(text, kind) <= width) return {text, cut: false}
  let end = text.length
  while (end > 0 && measure(text.slice(0, end).trimEnd() + '…', kind) > width) end--
  let kept = text.slice(0, end).trimEnd()
  const space = kept.lastIndexOf(' ')
  if (space > kept.length * 0.6) kept = kept.slice(0, space).trimEnd()
  return {text: kept + '…', cut: true}
}

// Lay text out over a number of lines, truncating the final line with an ellipsis.
export function clamp(text, kind, width, lines) {
  const words = text.split(/\s+/).filter(Boolean)
  const out = []
  let line = ''
  let i = 0
  for (; i < words.length && out.length < lines; i++) {
    const next = line ? line + ' ' + words[i] : words[i]
    if (measure(next, kind) <= width) { line = next; continue }
    if (!line) { out.push(fit(words[i], kind, width).text); continue }
    out.push(line)
    line = words[i]
  }
  const done = i >= words.length
  if (out.length < lines && line) { out.push(line); line = '' }
  const truncated = !done || (line && out.length >= lines)
  let result = out.slice(0, lines)
  if (truncated && result.length) result[result.length - 1] = fit(result[result.length - 1] + ' …', kind, width).text.replace(/\s*…?$/, '') + '…'
  return {lines: result, truncated: !!truncated}
}

export function breadcrumb(url) {
  try {
    const parsed = new URL(url)
    const parts = parsed.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part))
    return parsed.protocol + '//' + parsed.host + (parts.length ? ' › ' + parts.join(' › ') : '')
  } catch {
    return url
  }
}
