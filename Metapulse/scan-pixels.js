// Runs in the current tab's isolated extension world. Collects tracking clues from the rendered page.
(() => {
  const scripts = Array.from(document.scripts, node => node.src).filter(Boolean).slice(0, 400)

  const inline = []
  const add = (vendor, kind, id) => inline.push({vendor, kind, id})
  const rules = [
    ['meta', 'init', /fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{6,20})/g],
    ['ga4', 'config', /gtag\(\s*['"]config['"]\s*,\s*['"](G-[A-Z0-9]+)['"]/g],
    ['ads', 'config', /gtag\(\s*['"]config['"]\s*,\s*['"](AW-\d+)['"]/g],
    ['ua', 'config', /['"](UA-\d{4,10}-\d{1,4})['"]/g],
    ['gtm', 'id', /['"](GTM-[A-Z0-9]{4,10})['"]/g],
    ['tiktok', 'load', /ttq\.load\(\s*['"]([A-Z0-9]+)['"]/g],
    ['linkedin', 'partner', /_linkedin_partner_id\s*=\s*['"]?(\d+)/g],
    ['pinterest', 'load', /pintrk\(\s*['"]load['"]\s*,\s*['"](\d+)['"]/g],
    ['hotjar', 'id', /hjid\s*:\s*(\d+)/g],
    ['clarity', 'id', /['"]clarity['"]\s*,\s*['"]script['"]\s*,\s*['"]([a-z0-9]+)['"]/g]
  ]
  let inspected = 0
  for (const node of document.scripts) {
    if (node.src || /ld\+json|json/i.test(node.type) || inspected++ >= 200) continue
    const code = node.textContent.slice(0, 250000)
    for (const [vendor, kind, pattern] of rules) {
      for (const match of code.matchAll(pattern)) add(vendor, kind, match[1])
    }
    for (const match of code.matchAll(/hbspt\.forms\.create\(\s*(\{[^}]*\})/g)) {
      const portal = match[1].match(/portalId\s*:\s*['"]?(\d+)/)?.[1]
      const form = match[1].match(/formId\s*:\s*['"]?([0-9a-f-]{8,40})/i)?.[1]
      if (portal) add('hubspot', 'form', form ? portal + '/' + form : portal)
    }
  }

  const vendors = /facebook\.(com|net)|google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net|googleadservices\.com|hubspot|hs-scripts|hsforms|hs-analytics|hsadspixel|tiktok|licdn|linkedin\.com|clarity\.ms|hotjar|pinterest|pinimg\.com\/ct|snapchat|sc-static|bat\.bing|\/g\/collect|\/j\/collect|\/collect\?/i
  const resources = performance.getEntriesByType('resource')
    .filter(entry => vendors.test(entry.name))
    .slice(0, 800)
    .map(entry => ({url: entry.name.slice(0, 2500), t: Math.round(entry.startTime), type: entry.initiatorType}))

  const noscript = []
  for (const node of document.querySelectorAll('noscript')) {
    const text = node.textContent || ''
    for (const match of text.matchAll(/facebook\.com\/tr\/?\?[^"'\s>]*id=(\d{6,20})/g)) noscript.push({vendor: 'meta', id: match[1]})
    for (const match of text.matchAll(/googletagmanager\.com\/ns\.html\?id=(GTM-[A-Z0-9]+)/g)) noscript.push({vendor: 'gtm', id: match[1]})
  }

  const cookieNames = document.cookie.split(';').map(part => part.split('=')[0].trim())
    .filter(name => /^(_fbp|_fbc|_ga|_ga_[A-Z0-9]+|_gid|_gcl_[a-z]+|hubspotutk|__hstc|__hssc|__hs_cookie_cat_pref|_ttp|_uet[a-z]+|_clck|_clsk|_hjSessionUser_\d+|_pin_unauth|li_fat_id)$/i.test(name))

  return {scripts, inline, resources, noscript, cookies: Array.from(new Set(cookieNames)), loadedAt: Math.round(performance.now())}
})()
