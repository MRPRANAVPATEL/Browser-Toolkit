import QRCode from './vendor/QRCode/index.js'
import levels from './vendor/QRCode/QRErrorCorrectLevel.js'

const input = document.querySelector('#content')
const canvas = document.querySelector('#qr')
const placeholder = document.querySelector('#placeholder')
const status = document.querySelector('#status')
const current = document.querySelector('#current')
const copy = document.querySelector('#copy')
const download = document.querySelector('#download')
const encoder = new TextEncoder()
const maxBytes = 2330
let tabUrl = ''
let hasEdited = false
let renderFrame = 0

function setReady(ready, message = '') {
  copy.disabled = !ready
  download.disabled = !ready
  canvas.hidden = !ready
  placeholder.hidden = ready
  status.textContent = message
}

function render() {
  setReady(false)
  if (!input.value) {
    placeholder.textContent = 'Enter a link or text to generate a QR code.'
    return
  }

  const bytes = encoder.encode(input.value)
  if (bytes.length > maxBytes) {
    placeholder.textContent = 'This text is too long for a single QR code.'
    status.textContent = 'Shorten the content to 2,330 UTF-8 bytes or fewer.'
    return
  }

  try {
    const code = new QRCode(0, levels.M)
    code.addData(input.value)
    code.make()

    const modules = code.getModuleCount()
    const quietZone = 4
    const scale = Math.ceil(768 / (modules + quietZone * 2))
    const size = (modules + quietZone * 2) * scale
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size, size)
    context.fillStyle = '#000'

    for (let row = 0; row < modules; row += 1) {
      for (let column = 0; column < modules; column += 1) {
        if (code.isDark(row, column)) {
          context.fillRect((column + quietZone) * scale, (row + quietZone) * scale, scale, scale)
        }
      }
    }

    setReady(true)
  } catch {
    placeholder.textContent = 'A QR code could not be generated for this content.'
  }
}

function resetToCurrentTab() {
  cancelAnimationFrame(renderFrame)
  input.value = tabUrl
  render()
}

input.addEventListener('input', () => {
  hasEdited = true
  copy.disabled = true
  download.disabled = true
  cancelAnimationFrame(renderFrame)
  renderFrame = requestAnimationFrame(render)
})

current.addEventListener('click', resetToCurrentTab)
document.querySelector('#close').addEventListener('click', () => window.close())

copy.addEventListener('click', async () => {
  try {
    const image = new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png')
    })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
    status.textContent = 'QR image copied.'
  } catch {
    status.textContent = 'Could not copy the image. You can download the PNG.'
  }
})

download.addEventListener('click', () => {
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = 'tab-qr.png'
  link.click()
})

try {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  tabUrl = tab?.url ?? ''
} catch {
  // The input still works when the browser cannot provide a tab URL.
}
current.disabled = !tabUrl
if (!hasEdited && tabUrl) {
  resetToCurrentTab()
} else if (!hasEdited) {
  status.textContent = 'Current tab URL unavailable. Paste a link or text.'
}
