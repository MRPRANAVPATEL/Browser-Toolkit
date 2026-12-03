(() => {
  const instance = Symbol.for('css-patch.extension.panel')
  if (globalThis[instance]) {
    globalThis[instance].startPicking()
    return
  }

  const fields = [
    ['Text color', 'color'],
    ['Background color', 'background-color'],
    ['Font size', 'font-size'],
    ['Font family', 'font-family'],
    ['Font weight', 'font-weight'],
    ['Line height', 'line-height'],
    ['Width', 'width'],
    ['Height', 'height'],
    ['Padding top', 'padding-top'],
    ['Padding right', 'padding-right'],
    ['Padding bottom', 'padding-bottom'],
    ['Padding left', 'padding-left'],
    ['Margin top', 'margin-top'],
    ['Margin right', 'margin-right'],
    ['Margin bottom', 'margin-bottom'],
    ['Margin left', 'margin-left'],
    ['Corner radius', 'border-radius'],
    ['Opacity', 'opacity']
  ]

  const host = document.createElement('div')
  host.style.setProperty('all', 'initial', 'important')
  host.style.setProperty('position', 'fixed', 'important')
  host.style.setProperty('inset', '0', 'important')
  host.style.setProperty('z-index', '2147483647', 'important')
  host.style.setProperty('pointer-events', 'none', 'important')
  const root = host.attachShadow({mode: 'closed'})
  const previewSheet = new CSSStyleSheet()
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    :host { color-scheme: light; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    aside {
      position: absolute;
      top: 12px;
      right: 12px;
      width: 342px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 24px);
      overflow: auto;
      overscroll-behavior: contain;
      background: #f9fbfd;
      border: 1px solid #c6d2e1;
      border-radius: 12px;
      box-shadow: 0 8px 30px #172b4533;
      pointer-events: auto;
      padding: 13px;
      color: #223047;
      text-align: left;
      font: 13px/1.42 system-ui, sans-serif;
    }
    button, input, textarea { color: inherit; font: inherit; }
    header, .actions, .fields {
      display: flex;
      align-items: center;
      gap: 7px;
    }
    header { justify-content: space-between; }
    h2 { margin: 0; font-size: 17px; font-weight: 675; }
    button {
      min-height: 30px;
      padding: 4px 9px;
      background: #fff;
      border: 1px solid #c6d2e1;
      border-radius: 7px;
      cursor: pointer;
    }
    button:hover:enabled { background: #eaf1fa; }
    button:disabled { opacity: .5; cursor: default; }
    button.primary { background: #214d82; border-color: #214d82; color: #fff; }
    button.primary:hover:enabled { background: #163c6a; }
    .close { min-width: 30px; }
    :focus-visible { outline: 2px solid #27569c; outline-offset: 2px; }
    .actions { margin-top: 8px; flex-wrap: wrap; }
    .hint { color: #4c5b6f; margin: 7px 0 0; }
    .hint:empty { display: none; }
    .selector {
      display: block;
      margin-top: 8px;
      padding: 5px 7px;
      border-radius: 6px;
      background: #eaf0f7;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .fields {
      align-items: flex-start;
      flex-wrap: wrap;
      max-height: 237px;
      overflow: auto;
      margin: 8px -3px 0;
      padding: 3px;
      scrollbar-gutter: stable;
    }
    .field {
      display: flex;
      flex: 0 0 calc((100% - 7px) / 2);
      min-width: 0;
      flex-direction: column;
      gap: 3px;
      font-size: 11px;
      font-weight: 600;
    }
    input, textarea {
      width: 100%;
      background: white;
      border: 1px solid #c6d2e1;
      border-radius: 6px;
      padding: 4px 6px;
      font-weight: 400;
    }
    input[aria-invalid="true"] { border-color: #a82d32; }
    input::placeholder { color: #536178; }
    .output { display: block; margin-top: 8px; font-weight: 600; }
    .editor-tip { display: block; margin-top: 2px; color: #4c5b6f; font-size: 11px; font-weight: 400; }
    textarea { display: block; margin-top: 4px; resize: vertical; max-height: 220px; font: 11px/1.5 monospace; }
    .highlight {
      position: absolute;
      box-shadow: inset 0 0 0 2px #2873d9;
      background: #397fde22;
      pointer-events: none;
    }
    @media (max-width: 760px) {
      aside { top: 8px; right: 8px; }
    }
    @media (max-width: 540px) {
      aside { top: auto; bottom: 8px; max-height: 58vh; }
    }
    @media (max-width: 360px) {
      aside { padding: 9px; }
      .fields { max-height: 150px; }
    }
    @media (max-width: 270px) {
      .field { flex-basis: 100%; }
    }
    @media (max-height: 535px) {
      .fields { max-height: 125px; }
    }
  `)
  root.adoptedStyleSheets = [sheet]

  function create(tag, text = '', className = '') {
    const node = document.createElement(tag)
    node.textContent = text
    node.className = className
    return node
  }

  function button(text, className, callback) {
    const node = create('button', text, className)
    node.type = 'button'
    node.addEventListener('click', callback)
    return node
  }

  const highlight = create('div', '', 'highlight')
  highlight.hidden = true
  const panel = create('aside')
  panel.setAttribute('aria-label', 'CSS Patch')
  const header = create('header')
  const title = create('h2', 'CSS Patch')
  const closeButton = button('✕', 'close', destroy)
  closeButton.setAttribute('aria-label', 'Close CSS Patch')
  header.append(title, closeButton)
  const hint = create('p', '', 'hint')
  hint.setAttribute('role', 'status')
  const actions = create('div', '', 'actions')
  const pickButton = button('Pick element', '', togglePicking)
  const resetButton = button('Reset', '', reset)
  const copyButton = button('Copy CSS', 'primary', copy)
  actions.append(pickButton, resetButton, copyButton)
  const selectorLabel = create('code', '', 'selector')
  selectorLabel.hidden = true
  const editors = create('div', '', 'fields')
  editors.hidden = true
  const outputLabel = create('label', 'CSS patch', 'output')
  outputLabel.hidden = true
  const output = create('textarea')
  output.rows = 4
  output.spellcheck = false
  output.autocomplete = 'off'
  output.setAttribute('aria-describedby', 'css-patch-editor-help')
  output.addEventListener('input', previewOutput)
  const editorTip = create('span', 'Edit the rule below or add another CSS rule.', 'editor-tip')
  editorTip.id = 'css-patch-editor-help'
  outputLabel.append(editorTip, output)
  panel.append(header, hint, selectorLabel, actions, editors, outputLabel)
  root.append(highlight, panel)

  let target = null
  let hovered = null
  let selector = ''
  let picking = false
  let customCss = null
  const inputs = new Map()
  const changes = new Map()

  for (const [label, property] of fields) {
    const wrapper = create('label', label, 'field')
    const input = create('input')
    input.type = 'text'
    input.spellcheck = false
    input.autocomplete = 'off'
    input.addEventListener('input', () => preview(property, input))
    wrapper.append(input)
    editors.append(wrapper)
    inputs.set(property, input)
  }

  function elementSelector(element) {
    const parts = []
    for (let node = element; node; node = node.parentElement) {
      if (node.id) {
        const id = '#' + CSS.escape(node.id)
        if (document.querySelectorAll(id).length === 1) {
          parts.unshift(id)
          break
        }
      }
      const tag = CSS.escape(node.localName)
      const siblings = node.parentElement
        ? Array.from(node.parentElement.children).filter(sibling => sibling.localName === node.localName)
        : []
      const position = siblings.indexOf(node) + 1
      parts.unshift(siblings.length > 1 ? tag + ':nth-of-type(' + position + ')' : tag)
    }
    return parts.join(' > ')
  }

  function syncButtons() {
    resetButton.disabled = !target
    copyButton.disabled = !changes.size && !customCss?.trim()
  }

  function updateOutput() {
    const declarations = Array.from(changes, ([property, state]) => '  ' + property + ': ' + state.value + ' !important;')
    const rule = selector ? selector + ' {\n' + (declarations.join('\n') || '  ') + '\n}' : ''
    const blocks = [customCss, declarations.length ? rule : ''].filter(Boolean)
    output.value = blocks.length ? blocks.join('\n\n') : customCss ?? rule
    outputLabel.hidden = !target
    syncButtons()
  }

  function applyCustomPreview(css) {
    previewSheet.replaceSync(css)
    const stylesheets = document.adoptedStyleSheets
    if (css.trim()) {
      if (!stylesheets.includes(previewSheet)) document.adoptedStyleSheets = [...stylesheets, previewSheet]
    } else if (stylesheets.includes(previewSheet)) {
      document.adoptedStyleSheets = stylesheets.filter(item => item !== previewSheet)
    }
  }

  function previewOutput() {
    // The editor owns the complete CSS after a hand edit. Release the previous inline overrides.
    customCss = output.value
    if (changes.size) clearQuickChanges()
    applyCustomPreview(customCss)
    syncButtons()
    hint.textContent = customCss.trim() ? 'CSS preview updated.' : 'Enter CSS to preview your changes.'
    drawHighlight()
  }

  function readInline(property) {
    return {
      value: target.style.getPropertyValue(property),
      priority: target.style.getPropertyPriority(property)
    }
  }

  function matchesValue(first, second) {
    return first.value === second.value && first.priority === second.priority
  }

  function editedProperties(property) {
    if (property !== 'border-radius') return [property]
    return ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(corner => 'border-' + corner + '-radius')
  }

  function restore(state) {
    // Preserve inline values that the page itself changed during the preview.
    for (const [property, original] of state.originals) {
      if (!matchesValue(readInline(property), state.applied.get(property))) continue
      if (original.value) {
        target.style.setProperty(property, original.value, original.priority)
      } else {
        target.style.removeProperty(property)
      }
    }
  }

  function clearQuickChanges() {
    if (target) {
      for (const state of changes.values()) restore(state)
    }
    changes.clear()
    for (const input of inputs.values()) {
      input.value = ''
      input.removeAttribute('aria-invalid')
    }
  }

  function clearChanges() {
    clearQuickChanges()
    customCss = null
    applyCustomPreview('')
    updateOutput()
  }

  function preview(property, input) {
    if (!target?.isConnected) {
      hint.textContent = 'This element was removed. Pick another element.'
      return
    }
    selector = elementSelector(target)
    selectorLabel.textContent = selector
    selectorLabel.title = selector
    const value = input.value.trim()
    const existing = changes.get(property)
    input.removeAttribute('aria-invalid')

    if (!value) {
      if (existing) restore(existing)
      changes.delete(property)
      hint.textContent = 'Enter CSS values to preview your changes.'
    } else if (!CSS.supports(property, value)) {
      input.setAttribute('aria-invalid', 'true')
      hint.textContent = 'Enter a valid value for ' + property + '.'
      return
    } else {
      const properties = editedProperties(property)
      const originals = new Map()
      for (const name of properties) {
        const current = readInline(name)
        const original = existing && matchesValue(current, existing.applied.get(name))
          ? existing.originals.get(name)
          : current
        originals.set(name, original)
      }
      target.style.setProperty(property, value, 'important')
      const applied = new Map(properties.map(name => [name, readInline(name)]))
      changes.set(property, {originals, applied, value: target.style.getPropertyValue(property)})
      hint.textContent = 'Preview applied.'
    }
    updateOutput()
    drawHighlight()
  }

  function reset() {
    clearChanges()
    hint.textContent = 'Preview reset.'
    drawHighlight()
  }

  async function copy() {
    const css = output.value
    if (!css.trim()) return
    try {
      await navigator.clipboard.writeText(css)
      hint.textContent = 'CSS copied.'
    } catch {
      output.focus()
      output.select()
      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {
        // The selected patch is still available for manual copying.
      }
      hint.textContent = copied ? 'CSS copied.' : 'Press Ctrl+C or ⌘C to copy the selected CSS.'
    }
  }

  function drawHighlight() {
    const element = picking ? hovered : target
    const rect = element?.isConnected ? element.getBoundingClientRect() : null
    const visible = rect && rect.width && rect.height
    highlight.hidden = !visible
    if (visible) {
      highlight.style.left = rect.left + 'px'
      highlight.style.top = rect.top + 'px'
      highlight.style.width = rect.width + 'px'
      highlight.style.height = rect.height + 'px'
    }
  }

  function choose(element) {
    if (target !== element) {
      clearChanges()
      target = element
      selector = elementSelector(element)
      selectorLabel.textContent = selector
      selectorLabel.title = selector
      selectorLabel.hidden = false
      editors.hidden = false
      const computed = getComputedStyle(element)
      for (const [property, input] of inputs) input.placeholder = computed.getPropertyValue(property).trim()
      updateOutput()
    }
    stopPicking()
  }

  function pickable(event) {
    return event.target instanceof Element && event.target !== host && !!event.target.style
  }

  function handleMove(event) {
    hovered = pickable(event) ? event.target : null
    drawHighlight()
  }

  function interceptPress(event) {
    if (picking && pickable(event) && event.button === 0) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }

  function handleClick(event) {
    if (!picking || !pickable(event) || event.button !== 0) return
    event.preventDefault()
    event.stopImmediatePropagation()
    choose(event.target)
  }

  function handleEscape(event) {
    if (picking && event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      stopPicking()
    }
  }

  function startPicking() {
    if (picking) return
    picking = true
    hovered = null
    pickButton.textContent = 'Cancel picking'
    hint.textContent = 'Hover and click a page element. Esc cancels.'
    drawHighlight()
  }

  function stopPicking() {
    picking = false
    hovered = null
    pickButton.textContent = 'Pick element'
    hint.textContent = target ? 'Enter CSS values to preview your changes.' : 'Pick a page element to start.'
    drawHighlight()
  }

  function togglePicking() {
    if (picking) stopPicking()
    else startPicking()
  }

  const listeners = new AbortController()
  const capture = {capture: true, signal: listeners.signal}
  window.addEventListener('pointermove', event => { if (picking) handleMove(event) }, capture)
  window.addEventListener('pointerdown', interceptPress, capture)
  window.addEventListener('pointerup', interceptPress, capture)
  window.addEventListener('click', handleClick, capture)
  window.addEventListener('keydown', handleEscape, capture)
  window.addEventListener('scroll', drawHighlight, {...capture, passive: true})
  window.addEventListener('resize', drawHighlight, {signal: listeners.signal})

  function destroy() {
    clearChanges()
    listeners.abort()
    host.remove()
    delete globalThis[instance]
  }

  document.documentElement.append(host)
  globalThis[instance] = {startPicking}
  updateOutput()
  startPicking()
})()
