import { HttpError } from './utils';

export function contentLengthOf(headers: Headers): number | null {
  const raw = headers.get('content-length');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

function assertDeclaredLength(headers: Headers, maxBytes: number, message: () => string): void {
  const declared = contentLengthOf(headers);
  if (declared !== null && declared > maxBytes) throw new HttpError(413, message());
}

export async function readRequestBytes(
  request: Request,
  maxBytes: number,
  tooLarge: string | ((maxBytes: number) => string),
): Promise<Uint8Array> {
  const message = () => (typeof tooLarge === 'function' ? tooLarge(maxBytes) : tooLarge);
  assertDeclaredLength(request.headers, maxBytes, message);

  const body = request.body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, message());
    }
    chunks.push(value);
  }
  if (!total) return new Uint8Array(0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
