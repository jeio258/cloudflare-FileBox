import encodeQR from 'qr';

export function generateQRCodeGIF(data: string, size: number = 200): Uint8Array {
  return encodeQR(data, 'gif', { scale: Math.max(1, Math.floor(size / 29)) });
}
