(() => {
  const instance = Symbol.for('stylepin.extension.panel')
  if (globalThis[instance]) {
    globalThis[instance].startPicking()
    return
  }

  /* ---------- field definitions ---------- */
  const groups = [
    {title: 'Typography', open: true, fields: [
      ['Text color', 'color', 'color'],
      ['Font size', 'font-size'],
      ['Font weight', 'font-weight'],
      ['Line height', 'line-height'],
      ['Letter spacing', 'letter-spacing'],
      ['Text align', 'text-align'],
      ['Text transform', 'text-transform'],
      ['Font family', 'font-family', 'wide']
    ]},
    {title: 'Background & effects', fields: [
      ['Background color', 'background-color', 'color'],
      ['Opacity', 'opacity'],
      ['Corner radius', 'border-radius'],
      ['Shadow', 'box-shadow', 'wide']
    ]},
    {title: 'Border', fields: [
      ['Border width', 'border-width'],
      ['Border style', 'border-style'],
      ['Border color', 'border-color', 'color']
    ]},
    {title: 'Size & layout', fields: [
      ['Width', 'width'],
      ['Height', 'height'],
      ['Max width', 'max-width'],
      ['Display', 'display'],
      ['Gap', 'gap'],
      ['Z-index', 'z-index']
    ]},
    {title: 'Spacing', open: true, quads: [
      ['Padding', 'padding'],
      ['Margin', 'margin']
    ]}
  ]
  const sides = ['top', 'right', 'bottom', 'left']
  const expansions = {
    'border-radius': ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(c => 'border-' + c + '-radius'),
    'border-width': sides.map(s => 'border-' + s + '-width'),
    'border-style': sides.map(s => 'border-' + s + '-style'),
    'border-color': sides.map(s => 'border-' + s + '-color')
  }

  /* ---------- tiny DOM helpers ---------- */
  const NS = 'http://www.w3.org/2000/svg'
  const icons = {
    close: ['M6 6l12 12M18 6L6 18'],
    pick: ['M5 3l14 7.5-6.2 2.3L10.5 19z'],
    reset: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5'],
    eye: ['M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z', ['circle', 12, 12, 3]],
    copy: [['rect', 9, 9, 13, 13, 2], 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
    up: ['M12 19V5M5 12l7-7 7 7'],
    down: ['M12 5v14M19 12l-7 7-7-7'],
    left: ['M19 12H5M12 19l-7-7 7-7'],
    right: ['M5 12h14M12 5l7 7-7 7'],
    sun: [['circle', 12, 12, 4], 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'],
    moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
    auto: [['circle', 12, 12, 9], 'M12 3a9 9 0 0 1 0 18z'],
    minus: ['M5 12h14'],
    plus: ['M12 5v14M5 12h14'],
    dockLeft: [['rect', 3, 4, 18, 16, 2], 'M9 4v16'],
    dockRight: [['rect', 3, 4, 18, 16, 2], 'M15 4v16'],
    tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z', ['circle', 7.5, 7.5, 1]]
  }

  function icon(name, size = 15) {
    const svg = document.createElementNS(NS, 'svg')
    for (const [key, value] of Object.entries({
      viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
      'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
    })) svg.setAttribute(key, value)
    for (const part of icons[name]) {
      let node
      if (typeof part === 'string') {
        node = document.createElementNS(NS, 'path')
        node.setAttribute('d', part)
      } else if (part[0] === 'circle') {
        node = document.createElementNS(NS, 'circle')
        node.setAttribute('cx', part[1]); node.setAttribute('cy', part[2]); node.setAttribute('r', part[3])
      } else {
        node = document.createElementNS(NS, 'rect')
        node.setAttribute('x', part[1]); node.setAttribute('y', part[2])
        node.setAttribute('width', part[3]); node.setAttribute('height', part[4]); node.setAttribute('rx', part[5])
      }
      svg.append(node)
    }
    return svg
  }

  function h(tag, props = {}, ...kids) {
    const node = document.createElement(tag)
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') node.className = value
      else if (key === 'text') node.textContent = value
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
      else if (value === true) node.setAttribute(key, '')
      else if (value !== false && value != null) node.setAttribute(key, value)
    }
    node.append(...kids.filter(kid => kid != null))
    return node
  }

  function button(label, iconName, className, callback, title) {
    const node = h('button', {type: 'button', class: className || '', title: title || label})
    if (iconName) node.append(icon(iconName))
    if (label) node.append(h('span', {text: label}))
    node.addEventListener('click', callback)
    return node
  }

  /* ---------- settings (remembered between visits) ---------- */
  const settingsKey = 'stylepin.settings'
  const settings = {theme: 'auto', keepEdits: true, selectorMode: 'smart'}
  const storage = (() => { try { return chrome.storage.local } catch { return null } })()

  async function loadSettings() {
    try {
      const saved = (await storage?.get(settingsKey))?.[settingsKey]
      if (saved && typeof saved === 'object') {
        for (const key of Object.keys(settings)) if (key in saved) settings[key] = saved[key]
      }
    } catch {
      // Settings simply fall back to the defaults.
    }
    applySettings()
  }

  function saveSettings() {
    try { storage?.set({[settingsKey]: settings}) } catch { /* not critical */ }
  }

  /* ---------- host + styles ---------- */
  const host = document.createElement('div')
  host.style.setProperty('all', 'initial', 'important')
  host.style.setProperty('position', 'fixed', 'important')
  host.style.setProperty('inset', '0', 'important')
  host.style.setProperty('z-index', '2147483647', 'important')
  host.style.setProperty('pointer-events', 'none', 'important')
  const root = host.attachShadow({mode: 'closed'})
  const previewSheet = new CSSStyleSheet()
  const pickSheet = new CSSStyleSheet()
  pickSheet.replaceSync('html, html * { cursor: crosshair !important; }')
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(`
    :host { color-scheme: light; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    aside {
      --bg: #ffffff; --bg2: #f4f5fb; --bd: #e1e4ef; --tx: #1b1f2e; --mut: #667085;
      --input: #ffffff; --code: #eef0f8; --acc: #5b5fe0; --acc-soft: #5b5fe01f;
      --danger: #d92d3a; --ok: #15803d; --shadow: 0 18px 50px #1b1f2e38, 0 2px 8px #1b1f2e1f;
    }
    @media (prefers-color-scheme: dark) {
      aside[data-theme="auto"] {
        --bg: #151722; --bg2: #1d2030; --bd: #2c3146; --tx: #e8eaf4; --mut: #98a1ba;
        --input: #0f111a; --code: #232739; --acc: #8f94ff; --acc-soft: #8f94ff26;
        --danger: #ff6b76; --ok: #4ade80; --shadow: 0 18px 50px #000a, 0 2px 8px #0008;
      }
    }
    aside[data-theme="dark"] {
      --bg: #151722; --bg2: #1d2030; --bd: #2c3146; --tx: #e8eaf4; --mut: #98a1ba;
      --input: #0f111a; --code: #232739; --acc: #8f94ff; --acc-soft: #8f94ff26;
      --danger: #ff6b76; --ok: #4ade80; --shadow: 0 18px 50px #000a, 0 2px 8px #0008;
    }
    aside {
      position: absolute; top: 12px; right: 12px; width: 356px;
      max-width: calc(100vw - 24px); max-height: calc(100vh - 24px);
      overflow: auto; overscroll-behavior: contain; scrollbar-width: thin;
      background: var(--bg); color: var(--tx); border: 1px solid var(--bd);
      border-radius: 16px; box-shadow: var(--shadow); pointer-events: auto;
      text-align: left; font: 12.5px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif;
    }
    aside.dock-left { left: 12px; right: auto; }
    button, input, textarea, select { color: inherit; font: inherit; }
    svg { flex: none; }
    .top { position: sticky; top: 0; z-index: 2; background: var(--bg); padding: 12px 12px 10px; border-bottom: 1px solid var(--bd); }
    header { display: flex; align-items: center; gap: 8px; cursor: grab; touch-action: none; user-select: none; }
    header.dragging { cursor: grabbing; }
    .logo {
      display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; color: #fff;
      background: linear-gradient(135deg, #6366f1, #c026d3); box-shadow: 0 2px 8px #6366f155;
    }
    h2 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -.01em; flex: 1; }
    .tools { display: flex; gap: 2px; }
    button {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 30px;
      padding: 4px 10px; background: var(--bg); border: 1px solid var(--bd); border-radius: 9px;
      cursor: pointer; font-weight: 600; transition: border-color .12s, transform .06s;
    }
    button:hover:enabled { background: var(--bg2); border-color: var(--acc); }
    button:active:enabled { transform: translateY(1px); }
    button:disabled { opacity: .45; cursor: default; }
    button.ghost { min-width: 28px; min-height: 28px; padding: 3px; border-color: transparent; background: transparent; color: var(--mut); }
    button.ghost:hover:enabled { color: var(--tx); background: var(--bg2); border-color: transparent; }
    button.ghost.on { color: var(--acc); background: var(--acc-soft); }
    button.primary { background: linear-gradient(135deg, #5b5fe0, #b323c9); border-color: transparent; color: #fff; }
    button.primary:hover:enabled { filter: brightness(1.08); border-color: transparent; background: linear-gradient(135deg, #5b5fe0, #b323c9); }
    button.small { min-height: 26px; padding: 2px 8px; font-size: 11.5px; }
    button.active { background: var(--acc-soft); border-color: var(--acc); color: var(--acc); }
    :focus-visible { outline: 2px solid var(--acc); outline-offset: 1px; }
    .actions { display: grid; grid-template-columns: 1fr 1fr 1fr 1.5fr; gap: 6px; margin-top: 10px; }
    .actions button { padding-inline: 4px; white-space: nowrap; }
    .hint { margin: 8px 0 0; color: var(--mut); font-size: 11.5px; }
    .hint:empty { display: none; }
    .body { padding: 10px 12px 12px; }
    .target { background: var(--bg2); border: 1px solid var(--bd); border-radius: 12px; padding: 9px 10px; }
    .info { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--mut); }
    .info b { color: var(--tx); font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .info span { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .selector {
      display: block; margin-top: 6px; padding: 5px 7px; border-radius: 7px; background: var(--code);
      font: 11px/1.4 ui-monospace, 'Cascadia Mono', Consolas, monospace;
      overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    }
    .nav { display: grid; grid-template-columns: repeat(4, 1fr) auto; gap: 5px; margin-top: 7px; }
    .nav button { min-height: 26px; padding: 2px; }
    details.group { margin-top: 8px; border: 1px solid var(--bd); border-radius: 12px; background: var(--bg); }
    details.group summary {
      display: flex; align-items: center; justify-content: space-between; padding: 8px 10px;
      font-weight: 700; font-size: 12px; cursor: pointer; list-style: none; user-select: none;
    }
    details.group summary::-webkit-details-marker { display: none; }
    details.group summary::after { content: '+'; color: var(--mut); font-weight: 500; font-size: 15px; line-height: 1; }
    details.group[open] summary::after { content: '–'; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 10px 10px; }
    .field { display: flex; flex-direction: column; gap: 3px; min-width: 0; font-size: 11px; font-weight: 600; color: var(--mut); }
    .field.wide { grid-column: 1 / -1; }
    .row { display: flex; align-items: stretch; gap: 5px; }
    input[type="text"], textarea, select {
      width: 100%; min-width: 0; background: var(--input); color: var(--tx); border: 1px solid var(--bd);
      border-radius: 8px; padding: 5px 8px; font-weight: 400;
    }
    input[type="text"] { min-height: 30px; font-size: 12px; }
    input[type="text"]:focus, textarea:focus, select:focus { border-color: var(--acc); outline: none; box-shadow: 0 0 0 3px var(--acc-soft); }
    input[aria-invalid="true"] { border-color: var(--danger); box-shadow: 0 0 0 3px #d92d3a22; }
    input::placeholder { color: var(--mut); opacity: .8; }
    input.swatch { flex: none; width: 30px; height: 30px; padding: 2px; border: 1px solid var(--bd); border-radius: 8px; background: var(--input); cursor: pointer; }
    .quad { grid-column: 1 / -1; }
    .quad-title { display: block; margin-bottom: 3px; font-size: 11px; font-weight: 600; color: var(--mut); }
    .quad-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
    .q { display: flex; flex-direction: column; gap: 2px; align-items: stretch; font-size: 10px; color: var(--mut); font-weight: 600; text-align: center; }
    .q input[type="text"] { padding-inline: 4px; text-align: center; min-height: 28px; }
    .output { display: block; margin-top: 10px; font-weight: 700; font-size: 12px; }
    .editor-tip { display: block; margin-top: 1px; color: var(--mut); font-size: 11px; font-weight: 400; }
    textarea {
      display: block; margin-top: 6px; resize: vertical; min-height: 92px; max-height: 260px;
      font: 11.5px/1.55 ui-monospace, 'Cascadia Mono', Consolas, monospace; tab-size: 2; white-space: pre;
    }
    .copy-row { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
    .prefs { display: flex; flex-direction: column; gap: 7px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--bd); color: var(--mut); font-size: 11.5px; }
    .prefs label { display: flex; align-items: center; gap: 7px; }
    .prefs input[type="checkbox"] { accent-color: var(--acc); margin: 0; }
    .prefs select { width: auto; padding: 2px 6px; min-height: 24px; }
    .foot { margin: 8px 0 0; color: var(--mut); font-size: 10.5px; }
    kbd { font: 10px ui-monospace, Consolas, monospace; padding: 0 4px; border: 1px solid var(--bd); border-bottom-width: 2px; border-radius: 4px; background: var(--bg2); }
    aside.collapsed .body, aside.collapsed .actions, aside.collapsed .hint { display: none; }
    aside.collapsed .top { border-bottom: 0; }
    .ov { position: absolute; pointer-events: none; }
    .ov-m { background: #f59e0b59; }
    .ov-p { background: #22c55e59; }
    .ov-c { background: #3b82f673; }
    .ov-b { box-shadow: inset 0 0 0 1.5px #2563ebcc; }
    .tag {
      position: absolute; pointer-events: none; max-width: 70vw; padding: 3px 8px; border-radius: 6px;
      background: #1e2233; color: #fff; font: 600 11px/1.4 ui-monospace, 'Cascadia Mono', Consolas, monospace;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 4px 14px #0005;
    }
    .tag i { font-style: normal; color: #a5b4fc; margin-left: 8px; }
    @media (max-width: 540px) {
      aside { top: auto; bottom: 8px; right: 8px; left: 8px; width: auto; max-height: 62vh; }
    }
    @media (max-width: 270px) { .grid { grid-template-columns: 1fr; } }
  `)
  root.adoptedStyleSheets = [sheet]

  /* ---------- state ---------- */
  let target = null
  let hovered = null
  let selector = ''
  let picking = false
  let customCss = null
  let skeleton = ''
  let suspended = false
  const inputs = new Map()
  const swatches = new Map()
  const changes = new Map()

  /* ---------- UI construction ---------- */
  const ovM = h('div', {class: 'ov ov-m'})
  const ovP = h('div', {class: 'ov ov-p'})
  const ovC = h('div', {class: 'ov ov-c'})
  const ovB = h('div', {class: 'ov ov-b'})
  const tagLabel = h('div', {class: 'tag'})
  const overlay = [ovM, ovP, ovC, ovB, tagLabel]
  for (const node of overlay) node.hidden = true

  const panel = h('aside', {'aria-label': 'StylePin', 'data-theme': 'auto'})
  const logo = h('span', {class: 'logo'}, icon('pick', 15))
  const themeButton = button('', 'auto', 'ghost', cycleTheme, 'Theme: auto')
  const dockButton = button('', 'dockLeft', 'ghost', toggleDock, 'Dock to the left')
  const collapseButton = button('', 'minus', 'ghost', toggleCollapse, 'Collapse panel')
  const closeButton = button('', 'close', 'ghost', destroy, 'Close StylePin')
  closeButton.setAttribute('aria-label', 'Close StylePin')
  const header = h('header', {}, logo, h('h2', {text: 'StylePin'}),
    h('div', {class: 'tools'}, themeButton, dockButton, collapseButton, closeButton))
  const hint = h('p', {class: 'hint', role: 'status'})
  const pickButton = button('Pick', 'pick', '', togglePicking, 'Pick an element')
  const resetButton = button('Reset', 'reset', '', reset, 'Reset all preview changes')
  const compareButton = button('Before', 'eye', '', toggleCompare, 'Compare with the original page')
  const copyButton = button('Copy CSS', 'copy', 'primary', copy, 'Copy the CSS patch')
  const actions = h('div', {class: 'actions'}, pickButton, resetButton, compareButton, copyButton)
  const top = h('div', {class: 'top'}, header, actions, hint)

  const infoName = h('b')
  const infoSize = h('span')
  const selectorLabel = h('code', {class: 'selector'})
  const navButtons = [
    button('', 'up', '', () => navigate('parent'), 'Select parent element'),
    button('', 'down', '', () => navigate('child'), 'Select first child'),
    button('', 'left', '', () => navigate('prev'), 'Select previous sibling'),
    button('', 'right', '', () => navigate('next'), 'Select next sibling')
  ]
  const copySelectorButton = button('', 'tag', '', copySelector, 'Copy selector')
  const targetCard = h('div', {class: 'target'}, h('div', {class: 'info'}, infoName, infoSize),
    selectorLabel, h('div', {class: 'nav'}, ...navButtons, copySelectorButton))
  targetCard.hidden = true

  const editors = h('div')
  editors.hidden = true

  function makeInput(label, property) {
    const input = h('input', {
      type: 'text', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': label
    })
    input.addEventListener('input', () => {
      preview(property, input)
      syncSwatch(property)
    })
    input.addEventListener('keydown', event => {
      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && step(input, property, event.key === 'ArrowUp' ? 1 : -1, event)) {
        event.preventDefault()
      }
    })
    inputs.set(property, input)
    return input
  }

  function field(label, property, kind) {
    const input = makeInput(label, property)
    const row = h('div', {class: 'row'}, input)
    if (kind === 'color') {
      const swatch = h('input', {type: 'color', class: 'swatch', 'aria-label': label + ' picker', title: 'Pick a color'})
      swatch.addEventListener('input', () => {
        input.value = swatch.value
        preview(property, input)
      })
      swatches.set(property, swatch)
      row.append(swatch)
    }
    return h('label', {class: kind === 'wide' ? 'field wide' : 'field'}, h('span', {text: label}), row)
  }

  function quad(title, prefix) {
    const row = h('div', {class: 'quad-row'})
    for (const side of sides) {
      const property = prefix + '-' + side
      const input = makeInput(title + ' ' + side, property)
      row.append(h('label', {class: 'q'}, h('span', {text: side[0].toUpperCase(), title: title + ' ' + side}), input))
    }
    return h('div', {class: 'quad'}, h('span', {class: 'quad-title', text: title}), row)
  }

  for (const group of groups) {
    const grid = h('div', {class: 'grid'})
    for (const [label, property, kind] of group.fields ?? []) grid.append(field(label, property, kind))
    for (const [title, prefix] of group.quads ?? []) grid.append(quad(title, prefix))
    editors.append(h('details', {class: 'group', open: group.open}, h('summary', {text: group.title}), grid))
  }

  const output = h('textarea', {rows: 5, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': 'stylepin-editor-help'})
  output.addEventListener('input', previewOutput)
  const editorTip = h('span', {class: 'editor-tip', id: 'stylepin-editor-help', text: 'Edit the rule below or add another CSS rule.'})
  const outputLabel = h('label', {class: 'output', text: 'CSS patch'}, editorTip, output)
  outputLabel.hidden = true
  const copyStyleButton = button('Copy as <style>', 'copy', 'small', copyStyle, 'Copy wrapped in a style tag')
  const copyRow = h('div', {class: 'copy-row'}, copyStyleButton)
  copyRow.hidden = true

  const keepBox = h('input', {type: 'checkbox'})
  keepBox.addEventListener('change', () => { settings.keepEdits = keepBox.checked; saveSettings() })
  const modeSelect = h('select', {'aria-label': 'Selector style'},
    h('option', {value: 'smart', text: 'Short (classes & IDs)'}), h('option', {value: 'path', text: 'Full path'}))
  modeSelect.addEventListener('change', () => {
    settings.selectorMode = modeSelect.value
    saveSettings()
    if (target) {
      selector = elementSelector(target)
      selectorLabel.textContent = selector
      selectorLabel.title = selector
      updateOutput()
    }
  })
  const prefs = h('div', {class: 'prefs'},
    h('label', {}, keepBox, h('span', {text: 'Keep edits when I pick another element'})),
    h('label', {}, h('span', {text: 'Selector style'}), modeSelect))
  prefs.hidden = true
  const foot = h('p', {class: 'foot'}, h('kbd', {text: 'Esc'}), ' cancel picking · ', h('kbd', {text: '↑'}), h('kbd', {text: '↓'}),
    ' nudge a value · ', h('kbd', {text: 'Shift'}), ' ×10 · ', h('kbd', {text: 'Alt'}), ' ×0.1')
  const body = h('div', {class: 'body'}, targetCard, editors, outputLabel, copyRow, prefs, foot)

  panel.append(top, body)
  root.append(...overlay, panel)

  // Keep typing inside the panel away from the page's own keyboard shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress']) panel.addEventListener(type, event => event.stopPropagation())

  /* ---------- settings + panel behaviour ---------- */
  const themes = ['auto', 'light', 'dark']
  const themeIcons = {auto: 'auto', light: 'sun', dark: 'moon'}

  function applySettings() {
    panel.dataset.theme = settings.theme
    themeButton.replaceChildren(icon(themeIcons[settings.theme]))
    themeButton.title = 'Theme: ' + settings.theme
    keepBox.checked = !!settings.keepEdits
    modeSelect.value = settings.selectorMode === 'path' ? 'path' : 'smart'
  }

  function cycleTheme() {
    settings.theme = themes[(themes.indexOf(settings.theme) + 1) % themes.length]
    applySettings()
    saveSettings()
  }

  function toggleDock() {
    const left = panel.classList.toggle('dock-left')
    panel.style.removeProperty('left')
    panel.style.removeProperty('top')
    panel.style.removeProperty('right')
    dockButton.replaceChildren(icon(left ? 'dockRight' : 'dockLeft'))
    dockButton.title = left ? 'Dock to the right' : 'Dock to the left'
  }

  function toggleCollapse() {
    const collapsed = panel.classList.toggle('collapsed')
    collapseButton.replaceChildren(icon(collapsed ? 'plus' : 'minus'))
    collapseButton.title = collapsed ? 'Expand panel' : 'Collapse panel'
  }

  // Drag the panel by its header.
  let drag = null
  header.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button')) return
    const rect = panel.getBoundingClientRect()
    drag = {dx: event.clientX - rect.left, dy: event.clientY - rect.top}
    header.classList.add('dragging')
    header.setPointerCapture(event.pointerId)
  })
  header.addEventListener('pointermove', event => {
    if (!drag) return
    const rect = panel.getBoundingClientRect()
    const left = Math.min(Math.max(0, event.clientX - drag.dx), Math.max(0, innerWidth - rect.width))
    const topPx = Math.min(Math.max(0, event.clientY - drag.dy), Math.max(0, innerHeight - 40))
    panel.style.setProperty('left', left + 'px')
    panel.style.setProperty('top', topPx + 'px')
    panel.style.setProperty('right', 'auto')
    panel.style.setProperty('bottom', 'auto')
  })
  const endDrag = event => {
    if (!drag) return
    drag = null
    header.classList.remove('dragging')
    try { header.releasePointerCapture(event.pointerId) } catch { /* already released */ }
  }
  header.addEventListener('pointerup', endDrag)
  header.addEventListener('pointercancel', endDrag)

  /* ---------- selectors ---------- */
  function pathSelector(element) {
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

  function stableClass(name) {
    return /^[a-z_-][\w-]*$/i.test(name) && name.length <= 40 && !/\d{3,}/.test(name) &&
      !/^(is|has|js|active|open|show|hover|focus|selected|current|visible|hidden|disabled)(-|$)/i.test(name) &&
      !/(^|[-_])(css|sc|jsx|emotion|svelte)-\w{4,}/i.test(name)
  }

  function smartPart(node) {
    const tag = CSS.escape(node.localName)
    const classes = Array.from(node.classList).filter(stableClass).slice(0, 2).map(name => '.' + CSS.escape(name)).join('')
    const base = tag + classes
    if (node.parentElement) {
      const same = Array.from(node.parentElement.children).filter(sibling => {
        try { return sibling.matches(base) } catch { return false }
      })
      if (same.length > 1) {
        const ofType = Array.from(node.parentElement.children).filter(sibling => sibling.localName === node.localName)
        return base + ':nth-of-type(' + (ofType.indexOf(node) + 1) + ')'
      }
    }
    return base
  }

  function isUnique(css, element) {
    try {
      const found = document.querySelectorAll(css)
      return found.length === 1 && found[0] === element
    } catch {
      return false
    }
  }

  function smartSelector(element) {
    const parts = []
    for (let node = element; node; node = node.parentElement) {
      if (node.id) {
        const id = '#' + CSS.escape(node.id)
        if (document.querySelectorAll(id).length === 1) {
          parts.unshift(id)
          return parts.join(' > ')
        }
      }
      parts.unshift(smartPart(node))
      const css = parts.join(' > ')
      if (isUnique(css, element)) return css
    }
    return parts.join(' > ')
  }

  function elementSelector(element) {
    return settings.selectorMode === 'path' ? pathSelector(element) : smartSelector(element)
  }

  /* ---------- output + preview ---------- */
  function cleanCss() {
    // A trailing empty rule is only the starting point for typing; it is not part of the patch.
    return output.value.replace(/(?:^|\n+)[^{}]*\{\s*\}\s*$/, '').trimEnd()
  }

  function syncButtons() {
    resetButton.disabled = !target && !customCss?.trim()
    copyButton.disabled = !cleanCss().trim()
    copyStyleButton.disabled = copyButton.disabled
    compareButton.disabled = !changes.size && !customCss?.trim()
  }

  function updateOutput() {
    const declarations = Array.from(changes, ([property, state]) => '  ' + property + ': ' + state.value + ' !important;')
    const rule = selector ? selector + ' {\n' + (declarations.join('\n') || '  ') + '\n}' : ''
    let base = customCss
    if (base && skeleton && declarations.length && base.endsWith(skeleton)) base = base.slice(0, -skeleton.length)
    const blocks = [base, declarations.length ? rule : ''].filter(Boolean)
    output.value = blocks.length ? blocks.join('\n\n') : customCss ?? rule
    outputLabel.hidden = !target
    copyRow.hidden = !target
    syncButtons()
  }

  function applyCustomPreview(css) {
    previewSheet.replaceSync(css)
    previewSheet.disabled = suspended
    const stylesheets = document.adoptedStyleSheets
    if (css.trim()) {
      if (!stylesheets.includes(previewSheet)) document.adoptedStyleSheets = [...stylesheets, previewSheet]
    } else if (stylesheets.includes(previewSheet)) {
      document.adoptedStyleSheets = stylesheets.filter(item => item !== previewSheet)
    }
  }

  function previewOutput() {
    // The editor owns the complete CSS after a hand edit. Release the previous inline overrides.
    setSuspended(false)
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
    return expansions[property] ?? [property]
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
    for (const property of swatches.keys()) syncSwatch(property)
  }

  function clearChanges() {
    setSuspended(false)
    clearQuickChanges()
    customCss = null
    skeleton = ''
    applyCustomPreview('')
    updateOutput()
  }

  function setSuspended(value) {
    if (suspended === value) return
    suspended = value
    previewSheet.disabled = value
    if (target?.isConnected) {
      for (const [property, state] of changes) {
        if (value) {
          restore(state)
        } else {
          target.style.setProperty(property, state.value, 'important')
          state.applied = new Map(editedProperties(property).map(name => [name, readInline(name)]))
        }
      }
    }
    compareButton.classList.toggle('active', value)
    compareButton.querySelector('span').textContent = value ? 'After' : 'Before'
    compareButton.title = value ? 'Show your changes again' : 'Compare with the original page'
    hint.textContent = value ? 'Showing the original page.' : 'Showing your changes.'
    drawHighlight()
  }

  function toggleCompare() {
    setSuspended(!suspended)
  }

  function preview(property, input) {
    if (!target?.isConnected) {
      hint.textContent = 'This element was removed. Pick another element.'
      return
    }
    setSuspended(false)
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
      if ((property === 'border-width' || property === 'border-color') && !changes.has('border-style') &&
          getComputedStyle(target).borderTopStyle === 'none') {
        hint.textContent = 'Preview applied. Set a border style such as solid to see the border.'
      }
    }
    updateOutput()
    updateInfo()
    drawHighlight()
  }

  function reset() {
    clearChanges()
    hint.textContent = 'Preview reset.'
    drawHighlight()
  }

  /* ---------- clipboard ---------- */
  async function writeClipboard(text, done) {
    try {
      await navigator.clipboard.writeText(text)
      hint.textContent = done
    } catch {
      const scratch = h('textarea', {style: 'position:fixed;left:-9999px;top:0;'})
      scratch.value = text
      root.append(scratch)
      scratch.focus()
      scratch.select()
      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {
        // Nothing else to try; the message below tells the person what to do.
      }
      scratch.remove()
      hint.textContent = copied ? done : 'Could not copy automatically. Select the CSS in the box and press Ctrl+C or ⌘C.'
      if (!copied && text === cleanCss()) {
        output.focus()
        output.select()
      }
    }
  }

  function copy() {
    const css = cleanCss()
    if (css.trim()) writeClipboard(css, 'CSS copied.')
  }

  function copyStyle() {
    const css = cleanCss()
    if (css.trim()) writeClipboard('<style>\n' + css + '\n</style>', 'CSS copied inside a <style> tag.')
  }

  function copySelector() {
    if (selector) writeClipboard(selector, 'Selector copied.')
  }

  /* ---------- colors, numbers, info ---------- */
  const colorContext = document.createElement('canvas').getContext('2d')

  function toHex(value) {
    if (!value || !CSS.supports('color', value)) return '#000000'
    colorContext.fillStyle = '#000000'
    colorContext.fillStyle = value
    const result = colorContext.fillStyle
    if (result.startsWith('#')) return result
    const parts = result.match(/[\d.]+/g)?.slice(0, 3).map(Number)
    if (!parts || parts.length < 3) return '#000000'
    return '#' + parts.map(part => Math.round(part).toString(16).padStart(2, '0')).join('')
  }

  function syncSwatch(property) {
    const swatch = swatches.get(property)
    const input = inputs.get(property)
    if (swatch && input) swatch.value = toHex(input.value.trim() || input.placeholder)
  }

  function step(input, property, direction, event) {
    let raw = input.value.trim() || input.placeholder
    if (property === 'z-index' && raw === 'auto') raw = '0'
    const match = raw.match(/^(-?\d*\.?\d+)([a-z%]*)$/i)
    if (!match) return false
    const unit = match[2]
    const base = property === 'opacity' ? 0.05 : property === 'line-height' && !unit ? 0.1 : 1
    const factor = event.shiftKey ? 10 : event.altKey ? 0.1 : 1
    let next = +(parseFloat(match[1]) + direction * base * factor).toFixed(3)
    if (property === 'opacity') next = Math.min(1, Math.max(0, next))
    input.value = next + unit
    preview(property, input)
    syncSwatch(property)
    return true
  }

  function describe(element) {
    const classes = Array.from(element.classList).slice(0, 2).map(name => '.' + name).join('')
    return element.localName + (element.id ? '#' + element.id : '') + classes
  }

  function updateInfo() {
    if (!target?.isConnected) return
    const rect = target.getBoundingClientRect()
    infoName.textContent = describe(target)
    infoName.title = describe(target)
    infoSize.textContent = Math.round(rect.width) + ' × ' + Math.round(rect.height)
  }

  /* ---------- highlight overlay ---------- */
  function px(style, property) {
    return parseFloat(style.getPropertyValue(property)) || 0
  }

  function place(node, rect) {
    node.style.left = rect.x + 'px'
    node.style.top = rect.y + 'px'
    node.style.width = Math.max(0, rect.w) + 'px'
    node.style.height = Math.max(0, rect.h) + 'px'
  }

  function ring(node, outer, inner) {
    place(node, outer)
    const clamp = (value, max) => Math.min(Math.max(value, 0), max)
    const x1 = clamp(inner.x - outer.x, outer.w)
    const y1 = clamp(inner.y - outer.y, outer.h)
    const x2 = clamp(inner.x - outer.x + inner.w, outer.w)
    const y2 = clamp(inner.y - outer.y + inner.h, outer.h)
    const w = Math.max(0, outer.w)
    const hgt = Math.max(0, outer.h)
    node.style.clipPath = 'polygon(evenodd, 0 0, ' + w + 'px 0, ' + w + 'px ' + hgt + 'px, 0 ' + hgt + 'px, 0 0, ' +
      x1 + 'px ' + y1 + 'px, ' + x1 + 'px ' + y2 + 'px, ' + x2 + 'px ' + y2 + 'px, ' + x2 + 'px ' + y1 + 'px, ' + x1 + 'px ' + y1 + 'px)'
  }

  function drawHighlight() {
    const element = picking ? hovered : target
    const rect = element?.isConnected ? element.getBoundingClientRect() : null
    const visible = rect && rect.width && rect.height
    for (const node of overlay) node.hidden = !visible
    if (!visible) return
    const style = getComputedStyle(element)
    const border = {x: rect.left, y: rect.top, w: rect.width, h: rect.height}
    const margin = {
      x: rect.left - px(style, 'margin-left'), y: rect.top - px(style, 'margin-top'),
      w: rect.width + px(style, 'margin-left') + px(style, 'margin-right'),
      h: rect.height + px(style, 'margin-top') + px(style, 'margin-bottom')
    }
    const padding = {
      x: border.x + px(style, 'border-left-width'), y: border.y + px(style, 'border-top-width'),
      w: border.w - px(style, 'border-left-width') - px(style, 'border-right-width'),
      h: border.h - px(style, 'border-top-width') - px(style, 'border-bottom-width')
    }
    const content = {
      x: padding.x + px(style, 'padding-left'), y: padding.y + px(style, 'padding-top'),
      w: padding.w - px(style, 'padding-left') - px(style, 'padding-right'),
      h: padding.h - px(style, 'padding-top') - px(style, 'padding-bottom')
    }
    ring(ovM, margin, border)
    ring(ovP, padding, content)
    place(ovC, content)
    place(ovB, border)

    tagLabel.replaceChildren(describe(element), h('i', {text: Math.round(rect.width) + ' × ' + Math.round(rect.height)}))
    const labelTop = rect.top - 26 >= 4 ? rect.top - 26 : Math.min(rect.bottom + 4, innerHeight - 26)
    tagLabel.style.left = Math.min(Math.max(4, rect.left), Math.max(4, innerWidth - 160)) + 'px'
    tagLabel.style.top = labelTop + 'px'
  }

  /* ---------- picking ---------- */
  function choose(element) {
    if (target !== element) {
      setSuspended(false)
      const hasWork = changes.size || customCss?.trim()
      if (settings.keepEdits && hasWork) {
        // Fold everything so far into the editable CSS so the preview keeps working.
        let css = output.value
        if (skeleton && css.endsWith(skeleton)) css = css.slice(0, -skeleton.length)
        css = css.trimEnd()
        clearQuickChanges()
        customCss = css
        applyCustomPreview(css)
      } else {
        clearChanges()
      }
      target = element
      selector = elementSelector(element)
      selectorLabel.textContent = selector
      selectorLabel.title = selector
      targetCard.hidden = false
      editors.hidden = false
      prefs.hidden = false
      const computed = getComputedStyle(element)
      for (const [property, input] of inputs) input.placeholder = computed.getPropertyValue(property).trim()
      for (const property of swatches.keys()) syncSwatch(property)
      skeleton = customCss?.trim() ? '\n\n' + selector + ' {\n  \n}' : ''
      if (skeleton) customCss += skeleton
      updateInfo()
      updateOutput()
    }
    stopPicking()
  }

  function navigate(kind) {
    if (!target?.isConnected) return
    let next
    if (kind === 'parent') next = target.parentElement
    else if (kind === 'child') next = target.firstElementChild
    else if (kind === 'prev') next = target.previousElementSibling
    else next = target.nextElementSibling
    while (next === host) next = kind === 'prev' ? next.previousElementSibling : next.nextElementSibling
    if (!next) {
      hint.textContent = {parent: 'This is the top element.', child: 'This element has no children.',
        prev: 'No previous sibling.', next: 'No next sibling.'}[kind]
      return
    }
    choose(next)
    hint.textContent = 'Selected ' + describe(next) + '.'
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

  function setCrosshair(on) {
    const stylesheets = document.adoptedStyleSheets
    if (on && !stylesheets.includes(pickSheet)) document.adoptedStyleSheets = [...stylesheets, pickSheet]
    if (!on && stylesheets.includes(pickSheet)) document.adoptedStyleSheets = stylesheets.filter(item => item !== pickSheet)
  }

  function startPicking() {
    if (picking) return
    picking = true
    hovered = null
    pickButton.classList.add('active')
    pickButton.querySelector('span').textContent = 'Cancel'
    hint.textContent = 'Hover and click a page element. Esc cancels.'
    setCrosshair(true)
    drawHighlight()
  }

  function stopPicking() {
    picking = false
    hovered = null
    pickButton.classList.remove('active')
    pickButton.querySelector('span').textContent = 'Pick'
    hint.textContent = target ? 'Enter CSS values to preview your changes.' : 'Pick a page element to start.'
    setCrosshair(false)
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
    setCrosshair(false)
    clearChanges()
    listeners.abort()
    host.remove()
    delete globalThis[instance]
  }

  document.documentElement.append(host)
  globalThis[instance] = {startPicking}
  applySettings()
  loadSettings()
  updateOutput()
  startPicking()
})()
