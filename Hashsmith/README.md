# Hashsmith

Generate strong passwords and passphrases, then bcrypt-hash and verify them,
entirely on your device. A Manifest V3 extension for Microsoft Edge and Brave
(any Chromium browser). It makes no network requests (`connect-src 'none'`).

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` in Edge or `brave://extensions` in Brave.
3. Enable **Developer mode**, then choose **Load unpacked**.
4. Select the `Hashsmith` folder that contains `manifest.json`.
5. Shortcut: **Alt+Shift+K** (change it at `edge://extensions/shortcuts` or
   `brave://extensions/shortcuts`).

## Use

The password card at the top is always visible. Generate one, or type or paste
your own. A strength meter shows an entropy estimate. Typed passwords are scored
as if their characters were random, so treat it as a guide.

- **Generate**
  - *Random*: length 10–72 (slider or number), toggles for a–z, A–Z, 0–9 and
    special characters, an editable list of allowed special characters, and
    "avoid look-alike characters" (0 O 1 l I). Every selected type appears in
    the result.
  - *Passphrase*: 3–10 words from the EFF large wordlist, with a separator,
    optional capitals and an optional number.
- **Hash**: salted `$2b$` bcrypt hash, cost 8–14 (default 12). The result shows
  how long it took. **Hash it** on the card jumps straight here. Inputs above
  72 UTF-8 bytes are rejected so bcrypt never silently truncates.
- **Verify**: paste a bcrypt hash and check whether the password above produces
  it. **Use last hash** fills in the one you just made.
- **History**: the 50 most recent distinct generated or copied passwords stay in
  this browser profile (plaintext, never synced, no hashes). Entries start
  masked; show, copy or delete each one, clear everything, or switch saving off
  with **Save generated and copied passwords**.

Your generator settings, theme (auto / light / dark) and cost are remembered.
The eye button hides the password field while you work.

## Credits

bcrypt.js 3.0.3 (`vendor/LICENSE-bcryptjs`). Passphrase words: EFF Large Wordlist,
CC BY 3.0 US (`vendor/LICENSE-eff-wordlist.txt`).

## Update

Replace the existing unpacked folder contents with this release and click
**Reload** on the extension card in the browser's extensions manager.
