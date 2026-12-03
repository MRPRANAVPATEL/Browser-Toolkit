import {analyze, report} from './review.js'

const byId = id => document.getElementById(id)
const status = byId('status')
const results = byId('results')
const rescan = byId('rescan')

let currentReport = ''

function make(tag, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  if (className) node.className = className
  return node
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    status.textContent = 'Copied to clipboard.'
  } catch {
    status.textContent = 'Clipboard unavailable.'
  }
}

function row(label, values, withLength = false) {
  const item = make('div', '', 'row')
  const top = make('div', '', 'row-top')
  const name = make('span')
  name.append(make('strong', label))
  if (withLength && values.length === 1) {
    name.append(make('span', Array.from(values[0]).length + ' characters', 'count'))
  }
  top.append(name)
  if (values.some(Boolean)) {
    const control = make('button', 'Copy', 'small')
    control.type = 'button'
    control.setAttribute('aria-label', 'Copy ' + label)
    control.addEventListener('click', () => copy(values.join('\n')))
    top.append(control)
  }
  item.append(top)
  for (const text of values.length ? values : ['Not set']) {
    item.append(make('p', text || '(empty value)', 'value'))
  }
  return item
}

function section(id, title) {
  const block = byId(id)
  block.querySelector('summary').textContent = title
  const body = block.querySelector('.section')
  body.replaceChildren()
  return body
}

async function jump(tabId, pageUrl, item) {
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId},
      args: [pageUrl, item.index, item.level, item.text],
      func: (url, index, level, text) => {
        if (location.href !== url) return false
        const node = document.querySelectorAll('h1,h2,h3,h4,h5,h6')[index]
        if (!node || Number(node.localName[1]) !== level) return false
        if (node.textContent.replace(/\s+/g, ' ').trim().slice(0, 250) !== text) return false
        node.scrollIntoView({behavior: 'instant', block: 'center'})
        node.animate([{outline: '3px solid #27569c'}, {outline: '3px solid transparent'}], {duration: 1600})
        return true
      }
    })
    if (frame?.result) window.close()
    else status.textContent = 'Heading changed. Rescan the current page.'
  } catch {
    status.textContent = 'Could not jump to the heading. Rescan the page.'
  }
}

function renderHeadings(page, tabId) {
  const body = section('headings', 'Headings · ' + page.headingTotal + ' total · ' + page.h1Total + ' H1')
  if (!page.headings.length) body.append(make('p', 'No headings found.', 'secondary'))
  for (const item of page.headings) {
    const control = make('button', 'H' + item.level + ' · ' + (item.text || '(empty)'), 'heading')
    control.type = 'button'
    control.style.paddingInlineStart = (6 + (item.level - 1) * 8) + 'px'
    control.addEventListener('click', () => jump(tabId, page.url, item))
    body.append(control)
  }
  if (page.headingTotal > page.headings.length) body.append(make('p', 'Showing the first 250 headings.', 'secondary'))
}

function socialCard(label, raw, data, pageUrl) {
  const card = make('div', '', 'social-card')
  card.append(make('h2', label))
  if (raw.image || data.image) {
    const image = make('img')
    image.loading = 'lazy'
    image.referrerPolicy = 'no-referrer'
    image.alt = ''
    image.addEventListener('error', () => image.replaceWith(make('p', 'Image preview unavailable.', 'secondary')))
    image.src = raw.image || data.image
    card.append(image)
  }
  card.append(make('p', raw.title || data.title || 'No title provided.'))
  if (raw.description || data.description) card.append(make('p', raw.description || data.description, 'secondary'))
  card.append(make('p', raw.url || data.url || pageUrl, 'secondary'))
  if (raw.card) card.append(make('p', 'Card type: ' + raw.card, 'secondary'))
  return card
}

function renderSocial(page) {
  const body = section('social', 'Social previews')
  body.append(make('p', 'Approximate previews from this page’s tags.', 'secondary'))
  body.append(socialCard('Open Graph', page.openGraph, {}, page.url))
  body.append(socialCard('X card', page.xCard, page.openGraph, page.url))
}

function renderDetails(page) {
  const images = page.images
  const imageBody = section('images', 'Image alt text · ' + images.missing + ' missing')
  imageBody.append(make('p', images.total + ' images · ' + images.missing + ' missing alt · ' + images.empty + ' empty alt'))
  if (images.examples.length) {
    const list = make('ul')
    for (const src of images.examples) list.append(make('li', src))
    imageBody.append(list)
    if (images.missing > images.examples.length) imageBody.append(make('p', 'Showing the first 30 missing alt attributes.', 'secondary'))
  }

  const schema = page.schema
  const schemaBody = section('schema', 'Structured data · ' + schema.blocks + ' JSON-LD blocks')
  const types = Object.entries(schema.types)
  if (types.length) {
    const list = make('ul')
    for (const [type, count] of types) list.append(make('li', type + ' × ' + count))
    schemaBody.append(list)
  } else schemaBody.append(make('p', 'No JSON-LD types found.', 'secondary'))
  if (schema.invalid.length) schemaBody.append(make('p', 'Malformed JSON in block(s): ' + schema.invalid.join(', ') + '.'))
}

function render(page, tabId) {
  const notes = analyze(page)
  currentReport = report(page, notes)
  byId('site').textContent = new URL(page.url).hostname
  byId('overview').replaceChildren(
    row('Title', page.titles, true),
    row('Meta description', page.descriptions, true),
    row('Canonical', page.canonicals.map(item => item.url || item.raw)),
    row('Robots meta', page.robots.map(item => item.key + ': ' + (item.value || '(empty)')))
  )
  const findings = byId('findings')
  findings.hidden = !notes.length
  findings.querySelector('summary').textContent = 'Findings · ' + notes.length
  findings.querySelector('ul').replaceChildren(...notes.map(note => make('li', note)))
  renderHeadings(page, tabId)
  renderSocial(page)
  renderDetails(page)
  results.hidden = false
}

async function scan() {
  rescan.disabled = true
  results.hidden = true
  currentReport = ''
  byId('site').textContent = ''
  status.textContent = 'Reading the current page…'
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
    if (tab?.id == null || !/^https?:/.test(tab.url || '')) throw new Error('No supported tab')
    const [frame] = await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['scan.js']})
    if (!frame?.result) throw new Error('No scan data')
    render(frame.result, tab.id)
    status.textContent = ''
  } catch {
    status.textContent = 'This tab can’t be inspected. Open a regular web page and try again.'
  } finally {
    rescan.disabled = false
  }
}

rescan.addEventListener('click', scan)
byId('copy').addEventListener('click', () => { if (currentReport) copy(currentReport) })
scan()
