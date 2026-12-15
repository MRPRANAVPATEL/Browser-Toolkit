// AuthVault - read QR codes from images (uses the bundled jsQR decoder, so it works in every browser).

function toImageData(bitmap, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** Returns the text of the first QR code found in the image, or null. */
export async function decodeBlob(blob) {
  const decode = globalThis.jsQR;
  if (typeof decode !== 'function') throw new Error('The QR reader did not load.');
  let bitmap;
  try { bitmap = await createImageBitmap(blob); }
  catch { throw new Error('That file is not an image AuthVault can read.'); }
  try {
    for (const side of [2400, 1200, 700]) {
      const image = toImageData(bitmap, side);
      const found = decode(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' });
      if (found && found.data) return found.data;
      if (Math.max(bitmap.width, bitmap.height) <= side) break;
    }
    return null;
  } finally { bitmap.close(); }
}

export function dataUrlToBlob(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const type = /^data:([^;]+)/.exec(head)?.[1] || 'image/png';
  const bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  return new Blob([bytes], { type });
}
