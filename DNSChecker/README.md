# DNS Checker

A Manifest V3 extension for Microsoft Edge and Brave.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` or `brave://extensions`.
3. Enable **Developer mode** and click **Load unpacked**.
4. Select the `DNSChecker` folder containing `manifest.json`.
5. Pin **DNS Checker** from the browser’s Extensions menu.

## Use

Paste a domain, subdomain, or web URL and click **Check DNS**. The
hostname is queried exactly, so enter `example.com` for the root
domain or `www.example.com` for the www record. **Use current tab**
checks the hostname of the page you are viewing.

Select **All types** or a specific record type. Available types are A,
AAAA, CNAME, MX, TXT, NS, SOA, and CAA. For a named TXT record such as
DMARC, enter its full name, for example `_dmarc.example.com`.

Choose Cloudflare, Google, or **Compare both**. The comparison ignores
answer order and TTL. Different resolvers can legitimately return
different answers due to caching or how a DNS provider serves requests.
This comparison reflects these two public resolvers and cannot confirm
propagation everywhere. **Copy results** gives you a plain-text report.
The extension distinguishes an empty answer, NXDOMAIN, DNS errors,
and HTTP or connectivity failures.

The extension sends the hostname and record types to the selected public
DNS provider. It does not send the URL path, credentials, or browser
history and has no separate backend.
