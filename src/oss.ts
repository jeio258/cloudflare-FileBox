import type { Env } from './types';
import { contentDisposition } from './utils';

export interface OssConfig {
  bucket: string;
  signingRegion: string;
  accessKeyId: string;
  accessKeySecret: string;
  endpoint: string;
}

export function ossConfigOf(env: Env): OssConfig | null {
  const bucket = env.OSS_BUCKET?.trim();
  const rawRegion = env.OSS_REGION?.trim();
  const accessKeyId = env.OSS_ACCESS_KEY_ID?.trim();
  const accessKeySecret = env.OSS_ACCESS_KEY_SECRET?.trim();
  if (!bucket || !rawRegion || !accessKeyId || !accessKeySecret) return null;
  const signingRegion = rawRegion.startsWith('oss-') ? rawRegion : `oss-${rawRegion}`;
  const hostRegion = signingRegion.slice(4);
  let endpoint = (env.OSS_ENDPOINT?.trim() || `https://${bucket}.oss-${hostRegion}.aliyuncs.com`).replace(/\/+$/, '');
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    endpoint = u.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
  return { bucket, signingRegion, accessKeyId, accessKeySecret, endpoint };
}

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer): string =>
  Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');

async function sha256(data: string | ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}

async function md5Base64(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('MD5', buf);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

async function hmac(key: string | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const k = typeof key === 'string' ? enc.encode(key) : key;
  return crypto.subtle.sign(
    'HMAC',
    await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
    enc.encode(data),
  );
}

async function signingKey(cfg: OssConfig, day: string): Promise<ArrayBuffer> {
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

function canonicalUri(key: string): string {
  return '/' + rfc3986(key.replace(/^\/+/, '')).replace(/%2F/g, '/');
}

function sortedQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => [rfc3986(k), rfc3986(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

function objectUrl(cfg: OssConfig, key: string, query = ''): string {
  return `${cfg.endpoint}${canonicalUri(key)}${query ? '?' + query : ''}`;
}

async function signRequest(
  cfg: OssConfig,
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
    canonicalUri(key),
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

async function presign(
  cfg: OssConfig,
  method: 'GET' | 'PUT',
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
    canonicalUri(key),
    sortedQuery(params),
    `host:${new URL(cfg.endpoint).host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = `AWS4-HMAC-SHA256\n${stamp}\n${scope}\n${await sha256(canon)}`;
  const signature = hex(await hmac(await signingKey(cfg, day), toSign));
  return objectUrl(cfg, key, sortedQuery({ ...params, 'X-Amz-Signature': signature }));
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export interface OssHead {
  size: number;
  etag: string;
  uploaded: Date;
}

export interface OssClient {
  presignPut(key: string, expiresSec?: number): Promise<string>;
  presignGet(key: string, filename?: string, expiresSec?: number): Promise<string>;
  presignPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, contentType: string): Promise<void>;
  head(key: string): Promise<OssHead | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<{ key: string; uploaded: Date; size: number }[]>;
  initMultipart(key: string, contentType: string): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
}

export function createOssClient(cfg: OssConfig): OssClient {
  const xmlTag = (xml: string, name: string): string =>
    new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

  return {
    presignPut: (key, expiresSec = 3600) => presign(cfg, 'PUT', key, {}, expiresSec),
    presignGet: (key, filename, expiresSec = 3600) => {
      const query: Record<string, string> = {};
      if (filename) query['response-content-disposition'] = contentDisposition(filename);
      return presign(cfg, 'GET', key, query, expiresSec);
    },
    presignPart: (key, uploadId, partNumber, expiresSec = 3600) =>
      presign(cfg, 'PUT', key, { partNumber: String(partNumber), uploadId }, expiresSec),

    async put(key, body, contentType) {
      const raw = typeof body === 'string'
        ? enc.encode(body)
        : body instanceof ArrayBuffer
          ? new Uint8Array(body)
          : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const res = await signRequest(cfg, 'PUT', key, {}, { 'content-type': contentType }, copy.buffer);
      if (!res.ok) throw new Error(`OSS put failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },

    async head(key) {
      const res = await signRequest(cfg, 'HEAD', key, {}, {}, '');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`OSS head failed: ${res.status}`);
      await res.body?.cancel().catch(() => {});
      const last = res.headers.get('last-modified');
      return {
        size: Number(res.headers.get('content-length') || 0),
        etag: res.headers.get('etag') ?? '',
        uploaded: last ? new Date(last) : new Date(),
      };
    },

    async delete(keys) {
      for (let i = 0; i < keys.length; i += 1000) {
        const batch = keys.slice(i, i + 1000);
        const xml = `<Delete><Quiet>true</Quiet>${batch
          .map((k) => `<Object><Key>${escapeXml(k)}</Key></Object>`)
          .join('')}</Delete>`;
        const raw = enc.encode(xml);
        const copy = new Uint8Array(raw.byteLength);
        copy.set(raw);
        const headers = { 'content-type': 'application/xml', 'content-md5': await md5Base64(copy.buffer) };
        const res = await signRequest(cfg, 'POST', '', { delete: '' }, headers, copy.buffer);
        if (!res.ok) throw new Error(`OSS delete failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
        const body = await res.text();
        const err = /<Error>[\s\S]*?<Code>([^<]*)<\/Code>/.exec(body)?.[1];
        if (err) throw new Error(`OSS delete error: ${err}`);
      }
    },

    async list(prefix) {
      const out: { key: string; uploaded: Date; size: number }[] = [];
      let marker = '';
      for (;;) {
        const query: Record<string, string> = { prefix, 'max-keys': '1000' };
        if (marker) query.marker = marker;
        const res = await signRequest(cfg, 'GET', '', query, {}, '');
        if (!res.ok) throw new Error(`OSS list failed: ${res.status}`);
        const xml = await res.text();
        for (const [, item] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          out.push({
            key: xmlTag(item, 'Key'),
            uploaded: new Date(xmlTag(item, 'LastModified')),
            size: Number(xmlTag(item, 'Size') || 0),
          });
        }
        if (xmlTag(xml, 'IsTruncated') !== 'true') break;
        const next = xmlTag(xml, 'NextMarker') || out[out.length - 1]?.key || '';
        if (!next || next === marker) break;
        marker = next;
      }
      return out;
    },

    async initMultipart(key, contentType) {
      const res = await signRequest(cfg, 'POST', key, { uploads: '' }, { 'content-type': contentType }, '');
      if (!res.ok) throw new Error(`OSS initiate multipart failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
      const id = xmlTag(await res.text(), 'UploadId');
      if (!id) throw new Error('OSS initiate multipart: missing UploadId');
      return id;
    },

    async completeMultipart(key, uploadId, parts) {
      const xml = `<CompleteMultipartUpload>${parts
        .map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${escapeXml(p.etag)}</ETag></Part>`)
        .join('')}</CompleteMultipartUpload>`;
      const raw = enc.encode(xml);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const res = await signRequest(cfg, 'POST', key, { uploadId }, { 'content-type': 'application/xml' }, copy.buffer);
      const body = await res.text();
      if (!res.ok || /<Error>/.test(body)) throw new Error(`OSS complete multipart failed: ${res.status} ${body.slice(0, 200)}`);
      if (!xmlTag(body, 'ETag')) throw new Error('OSS complete multipart: missing ETag');
    },

    async abortMultipart(key, uploadId) {
      const res = await signRequest(cfg, 'DELETE', key, { uploadId }, {}, '');
      if (res.ok || res.status === 404) return;
      throw new Error(`OSS abort multipart failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },
  };
}
