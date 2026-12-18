const serviceSites = new Map([
  ['cloudflare', ['cloudflare.com']],
  ['facebook', ['facebook.com']],
  ['github', ['github.com']],
  ['gitlab', ['gitlab.com']],
  ['gmail', ['google.com']],
  ['google', ['google.com']],
  ['hostinger', ['hostinger.com', 'hostinger.in']],
  ['instagram', ['instagram.com']],
  ['linkedin', ['linkedin.com']],
  ['microsoft', ['microsoft.com', 'live.com', 'microsoftonline.com']],
  ['shopify', ['shopify.com', 'myshopify.com']]
]);

export function siteHostname(value) {
  const input = typeof value === 'string' ? value.trim() : '';
  if (!input || /[\s\\]/.test(input)) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : 'https://' + input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    const host = url.hostname.replace(/\.$/, '').replace(/^www\./, '');
    if (host === 'localhost' || host.startsWith('[')) return host;
    return /^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(host) ? host : '';
  } catch {
    return '';
  }
}

function includesHost(host, site) {
  return site !== '' && (host === site || host.endsWith('.' + site));
}

function matchesSite(account, host) {
  if (account.site) return includesHost(host, account.site);
  const issuer = account.issuer.toLowerCase();
  if (serviceSites.get(issuer)?.some(site => includesHost(host, site))) return true;
  for (const name of [account.issuer, account.label]) {
    // Ignore email addresses used as account labels. They describe the user.
    const tokens = name.split(/[\s(),;<>"']+/);
    if (tokens.some(token => !token.includes('@') && includesHost(host, siteHostname(token)))) return true;
  }
  return false;
}

// Partition in display order without changing the saved order in the vault.
export function accountsBySite(accounts, host) {
  const pinned = [];
  const related = [];
  const other = [];
  for (const account of accounts) {
    if (account.pinned) pinned.push(account);
    else if (host && matchesSite(account, host)) related.push(account);
    else other.push(account);
  }
  return { pinned, related, other };
}
