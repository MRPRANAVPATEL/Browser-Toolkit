export const types = Object.freeze({
  A: 1,
  AAAA: 28,
  CNAME: 5,
  MX: 15,
  TXT: 16,
  NS: 2,
  SOA: 6,
  CAA: 257
})

const typeNames = new Map(Object.entries(types).map(([label, number]) => [number, label]))

export const resolvers = Object.freeze({
  cloudflare: {label: 'Cloudflare', endpoint: 'https://cloudflare-dns.com/dns-query'},
  google: {label: 'Google', endpoint: 'https://dns.google/resolve'}
})

const statusNames = new Map([
  [1, 'Format error'],
  [2, 'SERVFAIL'],
  [3, 'NXDOMAIN'],
  [4, 'Not implemented'],
  [5, 'Refused']
])

export function getDomain(input) {
  const value = input.trim()
  if (!value || /[\s\\]/.test(value)) throw new Error('Enter a domain or a web URL.')
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'https://' + value
  let url
  try {
    url = new URL(candidate)
  } catch {
    throw new Error('Enter a valid domain or web URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter a domain or an HTTP(S) URL without credentials.')
  }

  // URL normalizes Unicode domains to their ASCII DNS form.
  const host = url.hostname.replace(/\.$/, '')
  const labels = host.split('.')
  if (/^(?:\d+\.){3}\d+$/.test(host) || host.startsWith('[')) {
    throw new Error('Enter a domain name instead of an IP address.')
  }
  if (!host || host.length > 253 || labels.some(label => !/^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/i.test(label))) {
    throw new Error('Enter a valid DNS name, such as example.com.')
  }
  return host
}

export function answerStatus(result) {
  if (result.error) return result.error
  if (result.status !== 0) return statusNames.get(result.status) || 'DNS error ' + result.status
  const count = result.records.filter(record => record.type === types[result.type]).length
  return count ? count + (count === 1 ? ' record' : ' records') : 'No ' + result.type + ' record'
}

export async function lookup(domain, type, resolver, signal, fetcher = fetch) {
  const url = new URL(resolvers[resolver].endpoint)
  url.searchParams.set('name', domain)
  url.searchParams.set('type', String(types[type]))
  if (resolver === 'google') url.searchParams.set('edns_client_subnet', '0.0.0.0/0')
  const timeout = AbortSignal.timeout(9000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  const result = {type, resolver, status: null, records: []}

  try {
    const response = await fetcher(url, {
      headers: {Accept: 'application/dns-json'},
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: requestSignal
    })
    if (!response.ok) return {...result, error: 'HTTP ' + response.status}
    let json
    try {
      json = await response.json()
    } catch (error) {
      if (requestSignal.aborted) throw error
      return {...result, error: 'Invalid resolver response'}
    }
    if (!Number.isInteger(json?.Status) || (json.Answer != null && !Array.isArray(json.Answer))) {
      return {...result, error: 'Invalid resolver response'}
    }
    const records = (json.Answer ?? [])
      .filter(record => record && Number.isInteger(record.type) && typeof record.name === 'string' && typeof record.data === 'string')
      .map(record => ({
        name: record.name,
        type: record.type,
        label: typeNames.get(record.type) || 'TYPE' + record.type,
        ttl: Number.isInteger(record.TTL) && record.TTL >= 0 ? record.TTL : null,
        value: record.data
      }))
    return {...result, status: json.Status, records}
  } catch {
    if (signal?.aborted) return {...result, error: 'Cancelled'}
    return {...result, error: timeout.aborted ? 'Timed out' : 'Resolver unavailable'}
  }
}

function normalizeName(name) {
  return name.toLowerCase().replace(/\.$/, '')
}

function normalizeIPv6(value) {
  try {
    return new URL('http://[' + value + ']/').hostname
  } catch {
    return value.toLowerCase()
  }
}

function normalizeRecord(record) {
  let value = record.value
  if ([types.CNAME, types.NS].includes(record.type)) value = normalizeName(value)
  else if (record.type === types.AAAA) value = normalizeIPv6(value)
  else if (record.type === types.MX) {
    value = value.replace(/^(\d+)\s+(\S+)$/, (_, priority, host) => Number(priority) + ' ' + normalizeName(host))
  } else if (record.type === types.SOA) {
    const parts = value.trim().split(/\s+/)
    if (parts.length === 7) value = [normalizeName(parts[0]), normalizeName(parts[1]), ...parts.slice(2)].join(' ')
  }
  return JSON.stringify([normalizeName(record.name), record.type, value])
}

export function compareAnswers(results) {
  if (results.length !== 2) return ''
  if (results.some(result => result.error || ![0, 3].includes(result.status))) return 'Comparison incomplete'
  const signature = result => JSON.stringify([
    result.status,
    [...new Set(result.records.map(normalizeRecord))].sort()
  ])
  return signature(results[0]) === signature(results[1]) ? 'Same answers' : 'Different answers'
}

export function formatReport(domain, results) {
  const lines = ['DNS Checker · ' + domain]
  for (const result of results) {
    lines.push('', result.type + ' · ' + resolvers[result.resolver].label + ' · ' + answerStatus(result))
    for (const record of result.records) {
      lines.push(record.name + '  ' + record.label + '  ' + record.value + (record.ttl === null ? '' : '  (TTL ' + record.ttl + 's)'))
    }
  }
  return lines.join('\n')
}
