# Metapulse

Metapulse combines MetaLens’s on-page SEO inspector with Pixel Check in one
Manifest V3 browser extension.

## Install

1. Download and extract the ZIP.
2. Open your browser’s **Extensions** page and turn on **Developer mode**.
3. Choose **Load unpacked** and select the `Metapulse` folder containing
   `manifest.json`.
4. Pin Metapulse to the toolbar. The suggested shortcut is **Alt+Shift+M**.

## Overview

Inspect the title, meta description, canonical URL, robots meta tags,
headings, image alt text, JSON-LD, and social metadata. Click a heading to
jump to it on the page. The search-result preview uses 60-character title
and 160-character description guides. Search engines can display different
titles and snippets.

## SEO audit

Check the document language and hreflang declarations, including duplicate
codes, missing URLs, and relative URLs. Open **SEO audit** to run the optional
network checks.

- **Check indexing** re-requests the public page to read `X-Robots-Tag`, checks
  `/robots.txt`, and tests up to five declared same-origin sitemaps. It tries
  `/sitemap.xml` when the robots file declares none.
- **Check links** verifies up to 40 unique public same-origin URLs and lists
  the response status, redirects, and link-level nofollow flags. The page
  scanner lists up to 500 unique HTTP(S) URLs. External URLs, query-string
  URLs, and common account or action URLs remain unchecked.

Network checks omit credentials. A redirect is reported when seen and is
not followed. The header check reflects the fresh response, which may differ
from the originally loaded page.

## Pixel Check

Find detectable **Meta Pixel**, **GA4**, **GTM**, and **HubSpot** tags, IDs,
and event names in the current page. Metapulse separates observed resource
requests from queued events and declared scripts. An event name in a queue
does not confirm delivery to a platform. Trigger an action on the page,
then reopen Metapulse or use **Rescan**.

Pixel Check uses page scripts, resource timing, and visible tracking queues.
Browser restrictions, consent rules, server-side tagging, POST bodies,
iframes, and events that have left the timing buffer can make some events
unavailable. The extension reads platform IDs and event names, without
collecting cookies or event payloads.

## Reports and settings

**Copy summary** provides a short plain-text report. Download **Markdown**
for reviews or **CSV** for spreadsheets. Run the optional SEO checks before
exporting if you want those results in the report.

Choose **Auto**, **Light**, or **Dark**. Metapulse remembers the theme and
the selected tab in the current browser profile. It has no backend or account.

> Built for personal use and web development practice. Install it at your own discretion.
