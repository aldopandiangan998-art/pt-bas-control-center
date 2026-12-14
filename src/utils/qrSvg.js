import QRCode from 'qrcode';

/**
 * Synchronously generate QR module matrix data for SVG rendering.
 */
export function buildQrMatrix(text) {
  if (!text) return null;
  try {
    const qr = QRCode.create(String(text), { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const data = qr.modules.data;
    const cells = [];
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (data[r * size + c]) {
          cells.push({ r, c });
        }
      }
    }
    return { size, cells };
  } catch (err) {
    console.warn('QR generation failed:', err);
    return null;
  }
}
