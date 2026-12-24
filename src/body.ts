/**
 * 请求体读取：统一 Content-Length 解析与带上限的流式读取，
 * 避免 JSON/表单/缩略图/分片各自无界 arrayBuffer 或各写一份逐块限长。
 */
import { HttpError } from './utils';

/** Content-Length 为合法非负整数时返回数值，缺失/非法返回 null（交由流式限长兜底） */
export function contentLengthOf(headers: Headers): number | null {
  const raw = headers.get('content-length');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

/** 已知声明超限时直接拒绝，不再消费请求体 */
function assertDeclaredLength(headers: Headers, maxBytes: number, message: () => string): void {
  const declared = contentLengthOf(headers);
  if (declared !== null && declared > maxBytes) throw new HttpError(413, message());
}

/** 逐块读取请求体并严密限长；未知或超长的 Content-Length 都不会绕过上限 */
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
