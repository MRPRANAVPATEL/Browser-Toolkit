# CSS Patch

A Manifest V3 extension for Microsoft Edge and Brave.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` or `brave://extensions`.
3. Enable **Developer mode**, click **Load unpacked**, and select the
   `CSSPatch` folder containing `manifest.json`.
4. Pin **CSS Patch** from the browser's Extensions menu.

## Use

Click **CSS Patch** in the toolbar to start picking. Hover over a page
element or section and click to select it. Press **Esc** to cancel picking.

The quick fields show the element’s current values as placeholders. Use
them to preview typography, color, dimensions, spacing, corners, and
opacity. The editable **CSS patch** box below the fields starts with a
rule for the selected element. Type inside that rule or add complete CSS
rules below it. The page previews valid CSS as you type. The embedded
preview does not load stylesheets via `@import`.

Hand edits take over the current patch. Further quick-field changes append
overrides below your custom CSS. **Copy CSS** copies the exact contents of
the box. Quick-field changes include `!important`, and selectors for
elements without a unique ID can depend on their position.

**Reset**, selecting another element, closing the panel, and reloading the
webpage clear the preview. The extension makes temporary changes to the
current tab.

## Update an existing installation

Replace the contents of the existing unpacked folder with this release.
In the browser’s extensions manager, click **Reload** on CSS Patch, then
refresh the webpage.
