import { HttpError, MAX_JSON_BODY_BYTES, MESSAGES } from './utils';

function declaredLength(headers: Headers): number | null {
  const raw = headers.get('content-length');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

export function assertDeclaredSize(
  request: Request,
  maxBytes: number,
  tooLarge: string | ((maxBytes: number) => string),
): void {
  const declared = declaredLength(request.headers);
  if (declared === null || declared <= maxBytes) return;
  throw new HttpError(413, typeof tooLarge === 'function' ? tooLarge(maxBytes) : tooLarge);
}

export async function readRequestBytes(
  request: Request,
  maxBytes: number,
  tooLarge: string | ((maxBytes: number) => string),
): Promise<Uint8Array> {
  assertDeclaredSize(request, maxBytes, tooLarge);
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new HttpError(413, typeof tooLarge === 'function' ? tooLarge(maxBytes) : tooLarge);
  }
  return new Uint8Array(buffer);
}

export async function readJsonBody(
  request: Request,
  optional = false,
): Promise<Record<string, unknown>> {
  const tooLarge = (max: number) => MESSAGES.bodyTooLarge(Math.floor(max / 1024));
  assertDeclaredSize(request, MAX_JSON_BODY_BYTES, tooLarge);
  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength) {
    if (optional) return {};
    throw new HttpError(422, MESSAGES.bodyRequired);
  }
  if (buffer.byteLength > MAX_JSON_BODY_BYTES) {
    throw new HttpError(413, tooLarge(MAX_JSON_BODY_BYTES));
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buffer)) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
  }
  if (optional) return {};
  throw new HttpError(422, MESSAGES.bodyRequired);
}
