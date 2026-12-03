import {types, resolvers, getDomain, lookup, answerStatus, compareAnswers, formatReport} from './dns.js'

const byId = id => document.getElementById(id)
const form = byId('lookup-form')
const input = byId('domain')
const typeSelect = byId('type')
const resolverSelect = byId('resolver')
const status = byId('lookup-status')
const resultsSection = byId('results-section')
const results = byId('results')
const copy = byId('copy')
const useTab = byId('use-tab')

let activeLookup
let report = ''

function create(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

for (const type of Object.keys(types)) {
  typeSelect.append(new Option(type, type))
}

function renderResult(result) {
  const part = create('div', '', 'resolver-result')
  const head = create('h4', resolvers[result.resolver].label)
  head.append(create('span', ' · ' + answerStatus(result), 'outcome'))
  part.append(head)
  if (result.records.length) {
    const list = create('ul', '', 'payload')
    for (const record of result.records) {
      const row = create('li')
      const ttl = record.ttl === null ? '' : ' · TTL ' + record.ttl + 's'
      row.append(create('code', record.value), create('span', record.label + ' · ' + record.name + ttl, 'meta'))
      list.append(row)
    }
    part.append(list)
  }
  return part
}

function renderGroup(type, answers) {
  const group = create('section', '', 'record-group')
  const heading = create('div', '', 'result-title')
  heading.append(create('h3', type))
  const comparison = compareAnswers(answers)
  if (comparison) {
    const color = comparison === 'Different answers' ? 'comparison different' : 'comparison'
    heading.append(create('span', comparison, color))
  }
  group.append(heading, ...answers.map(renderResult))
  return group
}

async function runLookup() {
  activeLookup?.abort()
  input.removeAttribute('aria-invalid')
  resultsSection.hidden = true
  results.replaceChildren()
  report = ''
  copy.disabled = true

  let domain
  try {
    domain = getDomain(input.value)
  } catch (error) {
    input.setAttribute('aria-invalid', 'true')
    status.textContent = error.message
    input.focus()
    return
  }

  const records = typeSelect.value === 'all' ? Object.keys(types) : [typeSelect.value]
  const providers = resolverSelect.value === 'both' ? Object.keys(resolvers) : [resolverSelect.value]
  const current = new AbortController()
  activeLookup = current
  status.textContent = 'Checking ' + domain + '…'
  byId('result-domain').textContent = domain

  const groups = await Promise.all(records.map(async type => ({
    type,
    answers: await Promise.all(providers.map(id => lookup(domain, type, id, current.signal)))
  })))
  if (current.signal.aborted) return

  for (const {type, answers} of groups) results.append(renderGroup(type, answers))
  const answers = groups.flatMap(group => group.answers)
  const failures = answers.filter(answer => answer.error).length
  status.textContent = failures === answers.length
    ? 'The selected resolver could not be reached or returned an error.'
    : failures ? 'Some queries could not be completed.' : ''
  report = formatReport(domain, answers)
  resultsSection.hidden = false
  copy.disabled = false
}

form.addEventListener('submit', event => {
  event.preventDefault()
  runLookup()
})

input.addEventListener('input', () => {
  if (input.hasAttribute('aria-invalid')) {
    input.removeAttribute('aria-invalid')
    status.textContent = ''
  }
})

useTab.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true})
    if (!/^https?:\/\//i.test(tab?.url || '')) throw new Error('No web tab')
    input.value = getDomain(tab.url)
    await runLookup()
  } catch {
    status.textContent = 'Enter a domain or open a web page to use its domain.'
    input.focus()
  }
})

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(report)
    status.textContent = 'DNS results copied.'
  } catch {
    status.textContent = 'Clipboard unavailable. Select the results to copy them manually.'
  }
})
