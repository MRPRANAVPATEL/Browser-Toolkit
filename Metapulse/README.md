# Metapulse

One click to check a page's SEO health, search and social previews, links and
tracking pixels. A Manifest V3 extension for Microsoft Edge and Brave (any
Chromium browser). It replaces MetaLens and adds Pixel Check.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` or `brave://extensions`.
3. Enable **Developer mode**, choose **Load unpacked**, and select the
   `Metapulse` folder that contains `manifest.json`.
4. Remove the old MetaLens extension so you do not run both.
5. Shortcut: **Alt+Shift+M** (change it at `edge://extensions/shortcuts` or
   `brave://extensions/shortcuts`).

## Tabs

- **Overview**: an SEO health score with findings sorted by severity and a list
  of passed checks. Title and description lengths (characters and pixels),
  canonical, robots, language and viewport are shown with copy buttons. It also
  detects the WordPress stack (version, theme, SEO plugin, known plugins) and
  shows technical details: HTTP status, server, cache and compression headers,
  `X-Robots-Tag`, robots.txt and sitemap.
- **Preview**: Google result preview (desktop and mobile) with pixel-based
  truncation, plus Open Graph and X (Twitter) card previews.
- **Content**: clickable heading outline (scrolls the page), image alt text,
  structured data types, hreflang, word count and top words.
- **Links**: link audit with filters. **Check link status** tests internal links
  for 200, redirects and 404s. **Also check external links** asks for extra
  permission to contact other sites. Warns about links to staging or temporary
  hosts, empty anchors and mixed content.
- **Pixels** (Pixel Check): finds Meta Pixel, GA4, Universal Analytics, Google
  Tag Manager, Google Ads, HubSpot, TikTok, LinkedIn, Pinterest, Hotjar and
  Clarity, with their IDs. Shows events already sent since the page loaded
  (with value, currency, event ID), commerce-event checklists for Meta and
  GA4, the recent `dataLayer`, and tracking cookies. It flags double installs,
  duplicate PageView, Purchase without value or currency, a missing event ID,
  and legacy Universal Analytics.

## Export

The export button in the header copies a Markdown report, copies a plain-language
client summary, downloads JSON, or downloads the links as CSV.

## Good to know

- Pixel events are what the page has sent since it loaded. After you click Add to
  Cart or reach checkout, reopen Metapulse to see the new events. Browsers keep
  roughly the last 250 requests, and events batched inside a request body (some
  GA4 hits) show as "event (batched)".
- A blocked or consent-gated pixel will show as installed with no events.
- The Google preview is an approximation. Google rewrites titles and snippets.
- Link checks cover up to 200 internal and 100 external links per run. Sites that
  block bots may answer 403.
- Permissions: `activeTab` and `scripting` read the current page when you open the
  popup, `storage` remembers your theme and tab, `clipboardWrite` powers the copy
  buttons. Contacting other sites is optional and only requested from the Links tab.
  Nothing is sent to any server of ours.

## Update

Replace the contents of the old unpacked folder with this release, click
**Reload** on the extension card, then refresh the webpage.
