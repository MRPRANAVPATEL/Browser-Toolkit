# StylePin

Pick any element on a page, tweak its CSS live, and copy a clean patch.
A Manifest V3 extension for Microsoft Edge and Brave (any Chromium browser).

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` or `brave://extensions`.
3. Enable **Developer mode**, click **Load unpacked**, and select the
   `StylePin` folder that contains `manifest.json`.
4. Pin **StylePin** from the Extensions menu. Shortcut: **Alt+Shift+P**
   (change it at `edge://extensions/shortcuts` or `brave://extensions/shortcuts`).

## Use

Click **StylePin** in the toolbar and hover over the page. A box-model overlay
shows margin (orange), padding (green) and content (blue). Click to select.
**Esc** cancels picking.

- **Quick fields** are grouped into Typography, Background & effects, Border,
  Size & layout and Spacing. Current values show as placeholders. Colour fields
  have a colour picker. Press **↑ / ↓** in a numeric field to nudge it
  (**Shift** ×10, **Alt** ×0.1).
- **CSS patch** is a live editor. Type inside the generated rule or add whole
  rules. Valid CSS previews as you type. `@import` is not loaded in the preview.
  Hand edits take over the patch; later quick-field changes append overrides.
- **Before / After** toggles between the original page and your changes.
- **Keep edits when I pick another element** (on by default) lets you build one
  patch across several elements. Turn it off to clear the preview on every pick.
- **↑ ↓ ← →** under the selector move to the parent, first child and siblings.
- **Selector style**: *Short* prefers IDs and stable classes, *Full path* uses
  the position-based path.
- **Copy CSS**, **Copy as <style>** and **Copy selector** put the result on the
  clipboard. Quick-field changes include `!important`.
- Drag the header to move the panel; the buttons switch theme (auto / light /
  dark), dock left or right, and collapse it.

**Reset**, closing the panel and reloading the page clear the preview. The
extension only makes temporary changes to the current tab.

## Update an existing installation

Replace the contents of the old unpacked folder with this release, click
**Reload** on the extension card, then refresh the webpage.
