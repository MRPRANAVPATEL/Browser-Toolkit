// Runs in the current tab's isolated extension world.
(() => {
  const results = new Map()
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT)
  const maxElements = 15000
  const maxAssets = 400
  let visited = 0
  let truncated = false

  function add(rawUrl, type, alt = '', width = 0, height = 0) {
    if (!rawUrl || rawUrl.length > 2000000) return
    let url
    try {
      url = new URL(rawUrl, document.baseURI)
    } catch {
      return
    }
    if (!['https:', 'http:', 'data:'].includes(url.protocol)) return
    if (url.protocol === 'data:' && !/^data:image\//i.test(url.href)) return

    const item = results.get(url.href)
    if (item) {
      item.alt ||= alt
      item.width ||= width
      item.height ||= height
      if (type === 'Image') item.type = type
      return
    }
    if (results.size >= maxAssets) {
      truncated = true
      return
    }
    results.set(url.href, {url: url.href, type, alt, width, height})
  }

  function addBackground(style) {
    // Computed styles serialize URL layers as quoted url() values.
    const pattern = /url\(\s*"((?:\\.|[^"\\])*)"\s*\)|url\(\s*'((?:\\.|[^'\\])*)'\s*\)|url\(\s*([^\s)]+)\s*\)/gi
    for (const match of style.matchAll(pattern)) {
      const url = (match[1] ?? match[2] ?? match[3]).replace(/\\(["'\\])/g, '$1')
      add(url, 'Background')
    }
  }

  do {
    const element = walker.currentNode
    if (visited++ >= maxElements || truncated) {
      truncated = true
      break
    }
    if (element instanceof HTMLImageElement) {
      const source = element.currentSrc || element.getAttribute('src')
      add(source, 'Image', element.alt, element.naturalWidth, element.naturalHeight)
      const lazySource = element.getAttribute('data-src') || element.getAttribute('data-lazy-src')
      if (lazySource && lazySource !== source && !element.naturalWidth) {
        add(lazySource, 'Image', element.alt)
      }
    }
    if (element instanceof HTMLVideoElement) {
      add(element.getAttribute('poster'), 'Poster')
    }

    // Backgrounds on hidden elements are deliberately skipped.
    const style = getComputedStyle(element)
    if (style.display !== 'none' && style.visibility !== 'hidden') {
      addBackground(style.backgroundImage)
    }
  } while (walker.nextNode())
  return {items: Array.from(results.values()), truncated}
})()
