# MetaLens

MetaLens inspects the current web page for SEO metadata in Microsoft Edge and Brave.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` in Edge or `brave://extensions` in Brave.
3. Turn on **Developer mode** and select **Load unpacked**.
4. Select the extracted `MetaLens` folder containing `manifest.json`.
5. Pin **MetaLens** from the browser's Extensions menu if you want it in the toolbar.

## Use

Open an HTTP or HTTPS page and click **MetaLens**. The overview shows the page
title, meta description, canonical URL, and robots meta directives. Expand
the lower sections to see findings, headings, social previews, image alt
text, and JSON-LD types. Click a heading to jump to it. **Copy SEO summary**
copies a plain-text report. Use **Rescan** after the page changes.

MetaLens reads the rendered main document. Robots findings use HTML meta
tags and do not inspect HTTP response headers or confirm whether a search
engine indexed the page. Social cards are approximate previews and their
images load directly from the URLs in the page's tags. Empty alt attributes
are counted separately from missing ones. MetaLens has no account or backend.
