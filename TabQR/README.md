# Tab QR

Tab QR is a Manifest V3 extension for Microsoft Edge and Brave.

## Install

1. Extract the ZIP to a folder you plan to keep.
2. Open `edge://extensions` in Edge or `brave://extensions` in Brave.
3. Enable **Developer mode** and click **Load unpacked**.
4. Select the extracted `TabQR` folder containing `manifest.json`.
5. Use the browser's Extensions menu to pin **Tab QR** to the toolbar.

## Use

Click **Tab QR** to load the current tab URL. Type or paste your own text
into the field to update the QR code. **Use current tab** restores the URL.
**Copy** copies the PNG image to the clipboard. **Download** saves the PNG.

QR generation happens locally and supports up to 2,330 UTF-8 bytes per code.
When the browser does not expose the current tab URL, paste a link or text
manually. A private or local URL encoded in a QR code still requires access
to that URL on the scanning device.
