# Browser-Toolkit

<!-- README SHOWCASE START -->

<div align="center">

[**Featured extensions**](#featured-extensions) &nbsp;·&nbsp; [**Download extensions**](#extensions) &nbsp;·&nbsp; [**Install in your browser**](#install) &nbsp;·&nbsp; [**Update an extension**](#update)

![Manifest V3](https://img.shields.io/badge/Extensions-Manifest%20V3-245D48)

**No ads** · **No lag from ad scripts** · **Clean, clutter-free UI** · **Easy to install and use**

</div>

<!-- README SHOWCASE END -->

**Thoughtfully built by Pranav Patel to make everyday browsing and web development easier.**

A collection of browser extensions built for everyday browsing and web development. Includes tools for live CSS editing, SEO and tracking tag audits, asset discovery, DNS lookups, QR codes, password generation with bcrypt hashing, and offline two-factor authentication. Each extension includes source code and a downloadable ZIP.

> Built for personal use and web development practice. Install and use these extensions at your own discretion.

## Featured extensions

### AuthVault

AuthVault generates time-based 2FA codes offline and stores your accounts in an
encrypted vault. Open it from the browser toolbar.

- **Add or import accounts.** Paste a setup key or an `otpauth://` link, scan a QR image, or import accounts from Google Authenticator. To add an account from a QR code on the current page, open **Add account** and select **Scan the QR code on this tab**. Review the details and save the account.
- **Import `.json` and `.txt` files.** In **Settings**, choose **Import from a backup** to restore an encrypted backup or import accounts from a supported plain JSON export or a text file of setup links.
- **Copy or fill codes.** See when a code expires, click to copy it, or click **Fill** beside an account to insert its current 2FA code into the verification field on the open page.
- **Rearrange and pin accounts.** Open **Settings → Arrange accounts** and drag accounts or use the arrows to change their order. Use the star to pin up to three accounts at the top. Switch between **My order** and **A to Z** in **Settings**.
- **See accounts for the current site.** Open AuthVault from the toolbar to see matching accounts below your pins, with the rest of your vault underneath. For an account with a generic name, open **Edit → Website** and enter a domain or choose **Use current website**.
- **Find and rename accounts.** Search the list or edit an account’s name.
- **Lock and back up your vault.** Set a master password and choose when the vault locks automatically. Export an encrypted backup to restore or merge accounts later.

[**Download AuthVault**](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/AuthVault.zip) · [View source](./AuthVault/)

### StylePin

StylePin upgrades CSS Patch with a redesigned editor for inspecting elements and
previewing CSS changes directly on the page. Click the toolbar icon to start
picking, or use **Alt+Shift+P**.

- **Visual element picker.** See margin, padding, and content in different colors, with the element name and dimensions in the overlay. Press **Esc** to cancel picking.
- **Quick CSS controls.** Adjust typography, backgrounds, borders, sizing, layout, spacing, shadows, and stacking order. Use color pickers and press **↑** or **↓** to nudge numeric values. Hold **Shift** for ×10 or **Alt** for ×0.1.
- **Live CSS editor.** Type a declaration into the generated rule or add complete rules. Toggle **Before / After** to compare the preview with the original page.
- **One patch across multiple elements.** Keep changes as you select another element. This is enabled by default and can be turned off. Use **Reset** to clear the preview.
- **Element navigation and export.** Move to the parent, first child, or siblings. Choose a short selector or full DOM path, then copy the selector, raw CSS, or CSS wrapped in a `<style>` tag.
- **Flexible panel.** Drag, dock left or right, or collapse it. Choose light, dark, or automatic theme. A toolbar badge indicates restricted tabs.

[**Download StylePin**](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/StylePin.zip) · [View source](./StylePin/)

### Hashsmith

Hashsmith generates passwords and passphrases and creates or verifies bcrypt hashes
locally. Open it from the toolbar or use **Alt+Shift+K**.

- **Password generator.** Start at 12 characters and adjust the length from 10 to 72. Choose lowercase, uppercase, digits, and symbols separately, edit the symbol list, and optionally exclude look-alike characters.
- **Passphrases.** Generate 3–10 words from the EFF Large Wordlist. Choose a separator and optionally capitalize the words or add a number.
- **Strength estimate.** See an estimated strength rating. Estimates for typed passwords assume random characters.
- **bcrypt hashing.** Choose cost 8–14, with 12 as the default. See how long the hash took and copy the result. Inputs over 72 UTF-8 bytes are rejected.
- **bcrypt verification.** Compare the current password with a pasted hash or reuse the last hash you generated.
- **Local history and settings.** Revisit the last 50 distinct generated or copied passwords. Entries start masked and can be shown, copied, or deleted individually. You can clear history or pause saving. Saved history is plaintext in your browser profile.
- **Popup controls.** Copy the password, hide or reveal it with the eye button, and choose light, dark, or automatic theme. Generator settings are remembered.

[**Download Hashsmith**](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/Hashsmith.zip) · [View source](./Hashsmith/)

## Extensions

| Extension | What it does | Source | Download |
| --- | --- | --- | --- |
| StylePin | Inspect the box model, preview CSS changes across elements, and copy the patch. | [Source](./StylePin/) | [StylePin.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/StylePin.zip) |
| Hashsmith | Generate passwords and passphrases, then create or verify bcrypt hashes locally. | [Source](./Hashsmith/) | [Hashsmith.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/Hashsmith.zip) |
| AuthVault | Generate offline 2FA codes, add accounts from setup keys or QR codes, and keep encrypted backups. | [Source](./AuthVault/) | [AuthVault.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/AuthVault.zip) |
| Tab QR | Create a QR code for the current tab or text you paste. | [Source](./TabQR/) | [TabQR.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/TabQR.zip) |
| Asset Finder | Find, preview, and download images and backgrounds from a page. | [Source](./AssetFinder/) | [AssetFinder.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/AssetFinder.zip) |
| Metapulse | Inspect SEO metadata and indexing, check links, detect tracking tags and events, and export audit reports. | [Source](./Metapulse/) | [Metapulse.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/Metapulse.zip) |
| DNS Checker | Look up DNS records and compare answers from Cloudflare and Google. | [Source](./DNSChecker/) | [DNSChecker.zip](https://github.com/MRPRANAVPATEL/Browser-Toolkit/raw/refs/heads/main/DNSChecker.zip) |

## Install

Use any browser that supports loading unpacked Chromium Manifest V3 extensions.

1. Download the ZIP for the extension you want and extract it.
2. Open your browser’s **Extensions** page.
3. Enable **Developer mode** and click **Load unpacked**.
4. Select the extracted folder containing `manifest.json`.
5. Pin the extension from your browser’s Extensions menu for quick access.

You can also clone the repository and load an individual extension folder directly from the repository root.

## Update

Extract the new ZIP and copy the contents of its extension folder into your existing unpacked folder. Then click **Reload** on the extension’s card in the browser’s Extensions page.

---

*Thoughtfully built by Pranav Patel to simplify everyday browser tasks.*
