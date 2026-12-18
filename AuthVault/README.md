# AuthVault

Two-factor codes (TOTP) for Chrome, Edge and Brave, kept in an encrypted vault on your own computer.
No account, no server, no internet access: the extension is not allowed to make network requests at all.

## Install

1. Unzip this folder somewhere permanent (Chrome reads it from there every time it starts).
2. Open `chrome://extensions` (Edge: `edge://extensions`) and switch on **Developer mode**.
3. Click **Load unpacked** and choose the `AuthVault` folder.
4. Pin the extension from the puzzle-piece menu. Shortcut: **Alt+Shift+A**.

The first time you open it you choose a **master password** (12+ characters). Nothing can recover it, so keep it safe and download a backup.

## Where do I use the master password? (Settings → Master password)

Switch each one on or off. **Turning a prompt off asks for your master password; turning it on again does not.**

| Option | When it is on | When it is off |
| --- | --- | --- |
| **Unlock AuthVault** | The password unlocks the vault. Auto-lock (when the popup closes, or after 1 / 5 / 15 / 60 min, or when the browser closes) applies. | AuthVault opens straight away, no password, no auto-lock. |
| **Before deleting** | Removing an account, or erasing the whole vault, asks for the password. | A simple "Remove?" confirmation instead. |
| **Before exporting** | Encrypted backup, plain `otpauth://` export and showing an account's setup key all ask for the password. | They run immediately. |
| **Don't use it** | (off by default) | Turning it on switches all three prompts off at once. Turning it off restores them. |

### The trade-off of "Unlock: off" and "Don't use it"

Your accounts are always stored encrypted. If you stop asking for the password at unlock, AuthVault has to keep the
decryption key on this computer so it can open by itself. Anyone who can use this browser profile (or read its files) can then
open your accounts. Use it only on a computer that only you use. Backup files you download are still encrypted with your master password.
Switching the option back on removes the stored key.

## What it does

- **Codes:** 6, 7 or 8 digits, SHA-1 / SHA-256 / SHA-512, any period. Countdown ring, a preview of the next code in the last 5 seconds, click to copy.
- **Add accounts four ways:** paste a setup key, paste an `otpauth://` link, choose / drop / paste (Ctrl+V) a QR image, or **scan the QR code on the tab you're looking at**.
- **Move from Google Authenticator:** paste its export link or scan its export QR; pick which accounts to import. Several `otpauth://` links pasted at once import together.
- **Fill into page:** the arrow button on a card types the code into the page's verification box (also handles split one-digit boxes). It only runs when you press it.
- **Organise:** search (press `/`), rename, view the setup key.
- **Current-site accounts.** Open AuthVault from the toolbar to see matches for the active website below pinned accounts. The rest of the vault stays visible and searchable. AuthVault uses domains in account names and recognizes common service names. To link an account yourself, open **Edit → Website** and enter a domain or choose **Use current website**. A linked domain also matches its subdomains.
- **Arrange accounts** (Settings → Arrange accounts): drag the handle or use the arrows to put accounts in any order. **Pin up to 3** accounts with the star; pinned ones always stay on top. Settings → Order switches between *My order* and *A to Z* (A to Z is the default until you arrange something).
- **Backups:** encrypted backup file, merge-import from a backup, plain `otpauth://` export (clearly marked unencrypted) for moving to another app.
- **Change master password**, **hide codes until clicked**, digit grouping. **Lock now** and **Open in a full tab** are in Settings.
- **Restores earlier backups** from the first "Authenticator Vault" script and from the "Totem" build.
- **Import from .json or .txt files** (Settings → Import from a backup, or on the first screen). AuthVault looks at what is inside, not the file name:
  - an encrypted AuthVault / Totem / Authenticator Vault backup, even if it was saved as `.txt` (asks for that backup's password);
  - a text file of `otpauth://` links (one per line, labels or notes around them are fine) or Google Authenticator export links;
  - plain JSON exports that list accounts with their keys (Aegis, 2FAS and similar layouts);
  - simple lines such as `GitHub, alice@x.com, JBSWY3DPEHPK3PXP`.

  Plain files are shown as a list so you choose which accounts to add; ones you already have are marked and unticked. Plain files contain your keys unencrypted, so delete them afterwards.

## Look

Light theme only, no theme setting. Warm cream, one brown accent, and red only for warnings and the last 5 seconds of a code. The top bar has just two buttons: **+** (add) and the gear (Settings).

## Coming from "Totem"?

- **Easiest:** in Totem download a backup, load AuthVault, choose **Settings → Import from a backup** (or **Restore from a backup file** on the first screen).
- **Keep the same vault in place:** copy these files over your old Totem folder and click **Reload** on `chrome://extensions`. Same extension, same data, your settings carry over.

(Per-account colours and the dark theme from Totem were dropped; the data in older backups is left untouched.)

## How your data is protected

- The master password goes through **PBKDF2-SHA256, 600,000 iterations** with a random 16-byte salt to make a 256-bit key.
- The account list (names *and* keys) is encrypted with **AES-256-GCM** and a fresh random IV on every save. A wrong password or any tampering fails authentication.
- Only the encrypted blob is written to `chrome.storage.local`. The master password is never stored. (Exception: the key kept on this device when you turn off the unlock prompt, see above.)
- While unlocked with the prompt on, the derived key is kept in `chrome.storage.session`: browser memory only, never written to disk, cleared when the browser closes or auto-lock runs out.
- A strict Content-Security-Policy applies (`script-src 'self'`, `connect-src 'none'`): no remote code, no network. Page content is built with DOM calls, never `innerHTML`.
- Writes to the vault are serialised with a Web Lock, so two AuthVault windows can't overwrite each other.

## Permissions, and why

| Permission | Used for |
| --- | --- |
| `storage` | the encrypted vault and your settings |
| `clipboardWrite` | copying a code when you click it |
| `alarms` | the auto-lock timer |
| `activeTab` | read the current tab's domain when you open AuthVault and capture the tab when you choose **Scan this tab** |
| `scripting` | enter a verification code when you choose **Fill** |

Site matching uses the tab's hostname locally. AuthVault reads page content only when you choose **Scan this tab** or **Fill**.

## Good to know

- Codes depend on your computer's clock. If a code is rejected, make sure the time is set automatically.
- Only time-based (TOTP) accounts are supported; counter-based (HOTP) ones are skipped with a message.
- Keep a backup somewhere other than this computer. If you lose the master password *and* the backup, the codes cannot be recovered. Also keep each service's own recovery codes.
- The browser's **Clear browsing data** with "cookies and other site data" for all time removes extension storage, so take a backup first.

## Files

`popup.html / popup.css / popup.js` interface · `totp.js` codes, links and Google import · `vault.js` encryption · `qr.js` QR reading · `fill.js` page fill · `background.js` auto-lock alarm · `vendor/jsQR.js` QR decoder (Apache-2.0, see `vendor/LICENSE-jsQR`)
