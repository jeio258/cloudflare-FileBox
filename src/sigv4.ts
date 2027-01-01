export interface SignerConfig {
  endpoint: string;
  signingRegion: string;
  accessKeyId: string;
  accessKeySecret: string;
  pathPrefix?: string;
}

const enc = new TextEncoder();

const hex = (buf: ArrayBuffer): string =>
  Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256(data: string | ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}

async function hmac(key: string | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const k = typeof key === 'string' ? enc.encode(key) : key;
  return crypto.subtle.sign(
    'HMAC',
    await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    enc.encode(data),
  );
}

async function signingKey(cfg: SignerConfig, day: string): Promise<ArrayBuffer> {
  const kDate = await hmac(`AWS4${cfg.accessKeySecret}`, day);
  const kRegion = await hmac(kDate, cfg.signingRegion);
  const kService = await hmac(kRegion, 's3');
  return hmac(kService, 'aws4_request');
}

function amzDate(): { stamp: string; day: string } {
  const d = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { stamp: d, day: d.slice(0, 8) };
}

function rfc3986(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function canonicalUri(cfg: SignerConfig, key: string): string {
  const path = '/' + rfc3986(key.replace(/^\/+/, '')).replace(/%2F/g, '/');
  return (cfg.pathPrefix ?? '') + path;
}

function sortedQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

function objectUrl(cfg: SignerConfig, key: string, query = ''): string {
  return `${cfg.endpoint}${canonicalUri(cfg, key)}${query ? '?' + query : ''}`;
}

export async function signRequest(
  cfg: SignerConfig,
  method: string,
  key: string,
  query: Record<string, string>,
  headers: Record<string, string>,
  payload: string | ArrayBuffer,
): Promise<Response> {
  const { stamp, day } = amzDate();
  const payloadHash = await sha256(payload);
  const allHeaders: Record<string, string> = {
    host: new URL(cfg.endpoint).host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': stamp,
    ...headers,
  };
  const lower = (s: string) => s.toLowerCase();
  const keys = Object.keys(allHeaders).map(lower).sort();
  const canonHeaders =
    keys.map((k) => `${k}:${String(allHeaders[Object.keys(allHeaders).find((o) => lower(o) === k)!]).trim()}`).join('\n') + '\n';
  const canon = [
    method,
    canonicalUri(cfg, key),
    sortedQuery(query),
    canonHeaders,
    keys.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${day}/${cfg.signingRegion}/s3/aws4_request`;
  const toSign = `AWS4-HMAC-SHA256\n${stamp}\n${scope}\n${await sha256(canon)}`;
  const signature = hex(await hmac(await signingKey(cfg, day), toSign));
  return fetch(objectUrl(cfg, key, sortedQuery(query)), {
    method,
    headers: {
      ...allHeaders,
      Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${keys.join(';')}, Signature=${signature}`,
    },
    body: method === 'GET' || method === 'HEAD' || method === 'DELETE' ? undefined : (payload as BodyInit),
  });
}

export async function presignUrl(
  cfg: SignerConfig,
  method: 'GET' | 'PUT' | 'HEAD',
  key: string,
  query: Record<string, string> = {},
  expiresSec = 3600,
): Promise<string> {
  const { stamp, day } = amzDate();
  const scope = `${day}/${cfg.signingRegion}/s3/aws4_request`;
  const params: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
    'X-Amz-Date': stamp,
    'X-Amz-Expires': String(expiresSec),
    'X-Amz-SignedHeaders': 'host',
    ...query,
  };
  const canon = [
    method,
    canonicalUri(cfg, key),
    sortedQuery(params),
    `host:${new URL(cfg.endpoint).host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = `AWS4-HMAC-SHA256\n${stamp}\n${scope}\n${await sha256(canon)}`;
  const signature = hex(await hmac(await signingKey(cfg, day), toSign));
  return objectUrl(cfg, key, sortedQuery({ ...params, 'X-Amz-Signature': signature }));
}
