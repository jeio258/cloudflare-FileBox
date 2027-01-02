type QrEncoder = typeof import('qr')['default'];

let loader: Promise<QrEncoder> | null = null;

export async function generateQRCodeGIF(data: string, size = 200): Promise<Uint8Array> {
  loader ??= import('qr').then((mod) => mod.default);
  const encode = await loader;
  return encode(data, 'gif', { scale: Math.max(1, Math.floor(size / 29)) });
}
