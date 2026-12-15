// Runs in the page's own JavaScript world so it can read tracker globals.
(() => {
  const out = {}
  const text = value => {
    if (value == null) return value
    if (typeof value === 'number' || typeof value === 'boolean') return value
    return String(value).slice(0, 120)
  }
  try {
    if (typeof window.fbq === 'function') {
      const state = typeof window.fbq.getState === 'function' ? window.fbq.getState() : null
      out.fbq = {
        version: text(window.fbq.version), loaded: !!window.fbq.loaded,
        pixels: (state?.pixels ?? []).map(pixel => String(pixel.id)).filter(Boolean),
        queued: Array.isArray(window.fbq.queue) ? window.fbq.queue.length : 0
      }
    }
  } catch { /* the page may block property access */ }
  try {
    out.gtm = Object.keys(window.google_tag_manager ?? {}).filter(key => /^(GTM|G|AW|UA|DC)-/.test(key)).slice(0, 12)
    out.hasGtag = typeof window.gtag === 'function'
  } catch { /* ignore */ }
  try {
    if (Array.isArray(window.dataLayer)) {
      out.dataLayerLength = window.dataLayer.length
      out.dataLayer = window.dataLayer.slice(-60).map(raw => {
        const item = raw && typeof raw === 'object' && typeof raw.length === 'number' && !Array.isArray(raw) ? Array.from(raw) : raw
        if (Array.isArray(item)) return {gtag: item.slice(0, 3).map(text)}
        if (!item || typeof item !== 'object') return {}
        const ecommerce = item.ecommerce && typeof item.ecommerce === 'object' ? item.ecommerce : {}
        return {
          event: text(item.event), value: text(ecommerce.value ?? item.value), currency: text(ecommerce.currency ?? item.currency),
          items: Array.isArray(ecommerce.items) ? ecommerce.items.length : undefined,
          transaction: text(ecommerce.transaction_id ?? item.transaction_id)
        }
      })
    }
  } catch { /* ignore */ }
  return out
})()
