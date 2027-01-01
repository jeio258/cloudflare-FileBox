/**
 * 阿里云 OSS S3 兼容协议客户端：SigV4 签名、预签名直传/直链、Multipart 与对象管理。
 * OSS_* 四项齐备时启用，凭据全部来自环境变量。
 */

import type { Env } from './types';

export interface OssConfig {
  bucket: string;
  /** 签名地域，形如 oss-cn-guangzhou */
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

export interface OssObject {
  body: ReadableStream<Uint8Array>;
  size: number;
  etag: string;
  uploaded: Date;
  contentType?: string;
  filename?: string;
}

export interface OssHead {
  size: number;
  etag: string;
  uploaded: Date;
  contentType?: string;
  filename?: string;
}

export interface OssStore {
  kind: 'oss';
  config: OssConfig;
  presignPut(key: string, expiresSec?: number): Promise<string>;
  presignGet(key: string, filename?: string, expiresSec?: number): Promise<string>;
  presignPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, meta: { contentType: string; filename?: string }): Promise<void>;
  head(key: string): Promise<OssHead | null>;
  get(key: string, range?: { offset: number; length: number }): Promise<OssObject | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<{ key: string; uploaded: Date; size: number }[]>;
  initMultipart(key: string, meta: { contentType: string; filename?: string }): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  uploadPart(key: string, uploadId: string, partNumber: number, data: string | ArrayBuffer | ArrayBufferView | ReadableStream): Promise<string>;
}

export function createOssStore(cfg: OssConfig): OssStore {
  const xmlTag = (xml: string, name: string): string =>
    new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

  const decodeFilename = (raw: string | null): string | undefined => {
    if (!raw) return undefined;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };

  const headFrom = (res: Response): OssHead => {
    const last = res.headers.get('last-modified');
    return {
      size: Number(res.headers.get('content-length') || 0),
      etag: res.headers.get('etag') ?? '',
      uploaded: last ? new Date(last) : new Date(),
      contentType: res.headers.get('content-type') ?? undefined,
      filename: decodeFilename(res.headers.get('x-amz-meta-filename')),
    };
  };

  return {
    kind: 'oss',
    config: cfg,
    presignPut: (key, expiresSec = 3600) => presign(cfg, 'PUT', key, {}, expiresSec),
    presignGet: (key, filename?: string, expiresSec = 3600) => {
      const query: Record<string, string> = {};
      if (filename) {
        const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
        query['response-content-disposition'] = `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
      }
      return presign(cfg, 'GET', key, query, expiresSec);
    },
    presignPart: (key, uploadId, partNumber, expiresSec = 3600) =>
      presign(cfg, 'PUT', key, { partNumber: String(partNumber), uploadId }, expiresSec),

    async put(key, body, meta) {
      const raw = typeof body === 'string'
        ? enc.encode(body)
        : body instanceof ArrayBuffer
          ? new Uint8Array(body)
          : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const headers: Record<string, string> = { 'content-type': meta.contentType };
      if (meta.filename) headers['x-amz-meta-filename'] = encodeURIComponent(meta.filename);
      const res = await signRequest(cfg, 'PUT', key, {}, headers, copy.buffer);
      if (!res.ok) throw new Error(`OSS put failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },

    async head(key) {
      const res = await signRequest(cfg, 'HEAD', key, {}, {}, '');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`OSS head failed: ${res.status}`);
      await res.body?.cancel().catch(() => {});
      return headFrom(res);
    },

    async get(key, range) {
      const headers: Record<string, string> = {};
      if (range) headers['range'] = `bytes=${range.offset}-${range.offset + range.length - 1}`;
      const res = await signRequest(cfg, 'GET', key, {}, headers, '');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`OSS get failed: ${res.status}`);
      return { ...headFrom(res), body: res.body!, size: Number(res.headers.get('content-length') || range?.length || 0) };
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
        const items = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)];
        for (const [, item] of items) {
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

    async initMultipart(key, meta) {
      const headers: Record<string, string> = { 'content-type': meta.contentType };
      if (meta.filename) headers['x-amz-meta-filename'] = encodeURIComponent(meta.filename);
      const res = await signRequest(cfg, 'POST', key, { uploads: '' }, headers, '');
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

    async uploadPart(key, uploadId, partNumber, data) {
      let payload: ArrayBuffer;
      if (typeof data === 'string') {
        payload = enc.encode(data).buffer as ArrayBuffer;
      } else if (data instanceof ArrayBuffer) {
        payload = data;
      } else if (data instanceof ReadableStream) {
        payload = await new Response(data).arrayBuffer();
      } else {
        const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        const copy = new Uint8Array(u8.byteLength);
        copy.set(u8);
        payload = copy.buffer;
      }
      const res = await signRequest(cfg, 'PUT', key, { partNumber: String(partNumber), uploadId }, {}, payload);
      if (!res.ok) throw new Error(`OSS uploadPart failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
      const etag = res.headers.get('etag');
      if (!etag) throw new Error('OSS uploadPart: missing ETag');
      return etag.replace(/^"|"$/g, '');
    },
  };
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
