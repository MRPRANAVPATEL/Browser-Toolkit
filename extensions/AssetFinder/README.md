# Asset Finder

A Manifest V3 extension for Microsoft Edge and Brave.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` or `brave://extensions`.
3. Enable **Developer mode**, click **Load unpacked**, and select the
   `AssetFinder` folder containing `manifest.json`.
4. Pin **Asset Finder** from the browser's Extensions menu.

## Use

Open a website and click **Asset Finder**. It scans the current page for image
elements, CSS background images, and video posters. Repeated source URLs
appear once. Search by filename or alt text, or filter by format or minimum
pixel width. Format is inferred from the filename or inline image MIME type.
The width filter checks image dimensions when they are unavailable from the
page, which can take a few seconds.

Click a thumbnail to open a larger preview. Copy a source URL or select one
or more items and click **Download selected**. The browser queues them in an
`Asset Finder` subfolder of its downloads location.

The scan covers the main document, up to 15,000 elements and 400 unique image
sources per scan. If more images load as you scroll, click **Rescan**. For
a frame that can be opened independently, open it in its own tab and scan
there. Some servers restrict hotlink previews or downloads. Media files,
canvas artwork, inline SVG markup, and temporary blob URLs are outside
the scan. The extension has no account or backend.
