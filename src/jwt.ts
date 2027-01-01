const enc = new TextEncoder();
const dec = new TextDecoder();

function b64uEncode(bytes: Uint8Array | ArrayBuffer): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64uDecode(str: string): Uint8Array<ArrayBuffer> {
  const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const HEADER = b64uEncode(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  const hit = keyCache.get(secret);
  if (hit) return hit;
  const imported = crypto.subtle
    .importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    .catch((e) => {
      keyCache.delete(secret);
      throw e;
    });
  if (keyCache.size >= 8) {
    const oldest = keyCache.keys().next().value;
    if (oldest !== undefined) keyCache.delete(oldest);
  }
  keyCache.set(secret, imported);
  return imported;
}

export async function signJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const body = `${HEADER}.${b64uEncode(enc.encode(JSON.stringify(payload)))}`;
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${b64uEncode(signature)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown> | null> {
  try {
    if (!token || token.length > 4096) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const head = JSON.parse(dec.decode(b64uDecode(header))) as { alg?: string; typ?: string };
    if (!head || head.alg !== 'HS256') return null;
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      b64uDecode(signature),
      enc.encode(`${header}.${payload}`),
    );
    if (!valid) return null;
    const data = JSON.parse(dec.decode(b64uDecode(payload))) as Record<string, unknown>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const exp = data.exp;
    if (typeof exp !== 'number' || !Number.isFinite(exp) || Date.now() >= exp * 1000) return null;
    return data;
  } catch {
    return null;
  }
}
