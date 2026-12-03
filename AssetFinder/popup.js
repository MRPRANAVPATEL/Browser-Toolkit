const byId = id => document.getElementById(id)
const assets = byId('assets')
const search = byId('search')
const format = byId('format')
const width = byId('width')
const scanButton = byId('scan')
const downloadButton = byId('download')
const status = byId('status')
const preview = byId('preview')
const previewImage = byId('preview-image')
const selected = new Set()
const dimensionQueue = []
const maxConcurrent = 6

let items = []
let runningChecks = 0
let scanVersion = 0
let renderFrame = 0
let downloading = false
let limited = false

function create(tag, text = '', className = '') {
  const element = document.createElement(tag)
  element.textContent = text
  element.className = className
  return element
}

function describe(item, index) {
  const url = new URL(item.url)
  let name = url.pathname.split('/').pop() || ''
  try {
    name = decodeURIComponent(name)
  } catch {
    // A malformed escape can still be displayed as part of the filename.
  }
  let type = name.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase() || 'unknown'
  if (url.protocol === 'data:') {
    type = item.url.match(/^data:image\/([a-z0-9.+-]+)/i)?.[1].toLowerCase() || 'unknown'
    name = ''
  }
  type = ({jpeg: 'jpg', 'svg+xml': 'svg', 'x-icon': 'ico', 'vnd.microsoft.icon': 'ico'})[type] || type
  return {
    ...item,
    id: index,
    name: name || 'image-' + (index + 1) + (type !== 'unknown' ? '.' + type : ''),
    format: type,
    dimensions: item.width && item.height ? 'known' : 'unknown'
  }
}

function summarize(item) {
  const size = item.width && item.height ? item.width + ' × ' + item.height : 'Size unavailable'
  return item.type + ' · ' + item.format.toUpperCase() + ' · ' + size
}

function updateDownload() {
  downloadButton.disabled = downloading || selected.size === 0
  downloadButton.textContent = selected.size ? 'Download selected (' + selected.size + ')' : 'Download selected'
}

function showPreview(item) {
  byId('preview-name').textContent = item.name
  byId('preview-status').textContent = ''
  previewImage.alt = item.alt || item.name
  previewImage.src = item.url
  if (!preview.open) preview.showModal()
}

function makeCard(item) {
  const card = create('article', '', 'card')
  const thumbnail = create('button', '', 'thumbnail')
  thumbnail.type = 'button'
  thumbnail.setAttribute('aria-label', 'Preview ' + item.name)
  const image = create('img')
  image.alt = ''
  image.loading = 'lazy'
  image.referrerPolicy = 'no-referrer'
  image.addEventListener('error', () => {
    thumbnail.textContent = 'Preview unavailable'
  })
  const meta = create('p', summarize(item), 'card-meta')
  image.addEventListener('load', () => {
    if (item.dimensions !== 'known' && image.naturalWidth) {
      item.width = image.naturalWidth
      item.height = image.naturalHeight
      item.dimensions = 'known'
      meta.textContent = summarize(item)
    }
  })
  image.src = item.url
  thumbnail.append(image)
  thumbnail.addEventListener('click', () => showPreview(item))

  const name = create('p', item.name, 'card-name')
  name.title = item.name
  const controls = create('div', '', 'card-actions')
  const label = create('label')
  const toggle = create('input')
  toggle.type = 'checkbox'
  toggle.checked = selected.has(item.id)
  toggle.setAttribute('aria-label', 'Select ' + item.name)
  toggle.addEventListener('change', () => {
    if (toggle.checked) selected.add(item.id)
    else selected.delete(item.id)
    updateDownload()
  })
  label.append(toggle, 'Select')

  const copy = create('button', 'Copy URL')
  copy.type = 'button'
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(item.url)
      status.textContent = 'Image URL copied.'
    } catch {
      status.textContent = 'Could not copy the image URL.'
    }
  })
  controls.append(label, copy)
  card.append(thumbnail, name, meta, controls)
  return card
}

function matchesTextAndFormat(item) {
  const query = search.value.trim().toLowerCase()
  const content = (item.name + ' ' + item.alt).toLowerCase()
  return (!format.value || item.format === format.value) && content.includes(query)
}

function render() {
  const minWidth = Number(width.value)
  const matches = items.filter(matchesTextAndFormat)
  const shown = matches.filter(item => minWidth === 0 || item.width >= minWidth)
  const pending = minWidth > 0 && matches.some(item => ['unknown', 'queued', 'checking'].includes(item.dimensions))
  const count = shown.length + (shown.length === 1 ? ' image' : ' images')
  byId('count').textContent = count + (pending ? ' · checking sizes' : limited ? ' · scan limit reached' : '')
  const fragment = document.createDocumentFragment()
  for (const item of shown) fragment.append(makeCard(item))
  assets.replaceChildren(fragment)
  updateDownload()

  if (minWidth > 0) {
    for (const item of matches) {
      if (item.dimensions === 'unknown') {
        item.dimensions = 'queued'
        dimensionQueue.push({item, version: scanVersion})
      }
    }
    checkDimensions()
  }
}

function checkDimensions() {
  while (runningChecks < maxConcurrent && dimensionQueue.length) {
    const {item, version} = dimensionQueue.shift()
    if (item.dimensions !== 'queued') continue
    if (!Number(width.value) || !matchesTextAndFormat(item)) {
      item.dimensions = 'unknown'
      continue
    }

    runningChecks++
    item.dimensions = 'checking'
    const image = new Image()
    image.referrerPolicy = 'no-referrer'
    const finish = () => {
      clearTimeout(timeout)
      image.onload = image.onerror = null
      if (item.dimensions !== 'known') {
        item.width = image.naturalWidth || 0
        item.height = image.naturalHeight || 0
        item.dimensions = item.width ? 'known' : 'failed'
      }
      image.removeAttribute('src')
      runningChecks--
      if (version === scanVersion && Number(width.value) > 0) {
        clearTimeout(renderFrame)
        renderFrame = setTimeout(render, 120)
      }
      checkDimensions()
    }
    const timeout = setTimeout(finish, 8000)
    image.onload = image.onerror = finish
    image.src = item.url
  }
}

async function scan() {
  scanButton.disabled = true
  status.textContent = 'Scanning current page…'
  scanVersion++
  dimensionQueue.length = 0
  clearTimeout(renderFrame)
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
    if (tab?.id == null) throw new Error('No active tab.')
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId: tab.id},
      files: ['scan.js']
    })
    items = frame.result.items.map(describe)
    limited = frame.result.truncated
    selected.clear()
    const oldFormat = format.value
    format.replaceChildren(new Option('All formats', ''))
    const types = Array.from(new Set(items.map(item => item.format))).sort()
    for (const type of types) format.add(new Option(type === 'unknown' ? 'Unknown' : type.toUpperCase(), type))
    if (types.includes(oldFormat)) format.value = oldFormat
    status.textContent = items.length ? '' : 'No supported images found. Scroll the page to load more, then rescan.'
  } catch {
    items = []
    limited = false
    selected.clear()
    format.replaceChildren(new Option('All formats', ''))
    status.textContent = 'This tab can’t be scanned. Open a regular web page and try again.'
  } finally {
    scanButton.disabled = false
    render()
  }
}

async function downloadSelected() {
  downloading = true
  scanButton.disabled = true
  updateDownload()
  const targets = items.filter(item => selected.has(item.id))
  try {
    const {queued} = await chrome.runtime.sendMessage({
      type: 'queue-downloads',
      items: targets.map(({id, name, url}) => ({id, name, url}))
    })
    for (const id of queued) selected.delete(id)
    const failures = targets.length - queued.length
    status.textContent = queued.length + ' queued in browser downloads' + (failures ? ' · ' + failures + ' could not be queued.' : '.')
  } catch {
    status.textContent = 'Unable to confirm the downloads. Check the browser’s Downloads list.'
  } finally {
    downloading = false
    scanButton.disabled = false
    render()
  }
}

previewImage.referrerPolicy = 'no-referrer'
previewImage.addEventListener('error', () => {
  byId('preview-status').textContent = 'Preview unavailable.'
})
byId('preview-close').addEventListener('click', () => preview.close())
preview.addEventListener('close', () => previewImage.removeAttribute('src'))
search.addEventListener('input', render)
format.addEventListener('change', render)
width.addEventListener('change', render)
scanButton.addEventListener('click', scan)
downloadButton.addEventListener('click', downloadSelected)
scan()
