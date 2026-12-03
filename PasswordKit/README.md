# Password Kit

Password generator and bcrypt hasher for Microsoft Edge and Brave.

## Install

1. Extract the ZIP and keep the extracted folder.
2. Open `edge://extensions` in Edge or `brave://extensions` in Brave.
3. Enable **Developer mode**, then choose **Load unpacked**.
4. Select the extracted `PasswordKit` folder that contains `manifest.json`.

## Use

Open **Password Kit** to get a random plaintext password. The generator
defaults to 12 characters. Lowercase letters and digits are always included.
Use the checkboxes to include uppercase letters and symbols, and edit
**Allowed special characters** to restrict the symbol pool. Click
**Generate password** after changing the settings.

Copy the suggestion, or type or paste a different password in the top
field. **Hash with bcrypt** produces a salted `$2b$` hash at cost 12.
**Copy hash** copies the resulting string in full. bcrypt inputs above
72 UTF-8 bytes are rejected to prevent silent truncation.

The extension uses Web Crypto for generation and a bundled copy of
bcrypt.js 3.0.3 for hashing. It makes no network requests. The bcrypt.js license is included in
`vendor/LICENSE-bcryptjs`.

## Password history

The 50 most recent distinct generated or copied plaintext passwords are
kept in this browser profile, including across restarts. A password is
marked **Copied** after it is copied from the popup. History entries start
masked. Open **Password history** to show, copy, or clear them. History is
stored as plaintext and does not sync or retain hashes.

## Update

Replace the existing unpacked folder contents with the new release and click
**Reload** on the Password Kit card in the browser’s extensions manager.
