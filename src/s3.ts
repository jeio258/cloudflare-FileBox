import type { Env, StorageKind } from './types';
import { contentDisposition } from './utils';
import { presignUrl, signRequest } from './sigv4';

export interface S3Config {
  kind: StorageKind;
  bucket: string;
  signingRegion: string;
  accessKeyId: string;
  accessKeySecret: string;
  endpoint: string;
  pathPrefix: string;
}

export function s3ConfigOf(env: Env): S3Config | null {
  const endpoint = env.S3_ENDPOINT?.trim().replace(/\/+$/, '');
  const bucket = env.S3_BUCKET?.trim();
  const signingRegion = env.S3_REGION?.trim();
  const accessKeyId = env.S3_ACCESS_KEY_ID?.trim();
  const accessKeySecret = env.S3_ACCESS_KEY_SECRET?.trim();
  if (!endpoint || !bucket || !signingRegion || !accessKeyId || !accessKeySecret) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const virtualHost = url.host.startsWith(`${bucket}.`);
  const isR2 = url.host.includes('.r2.cloudflarestorage.com') || signingRegion === 'auto';
  const normalizedRegion = !isR2 && !signingRegion.startsWith('oss-') ? `oss-${signingRegion}` : signingRegion;
  return {
    kind: isR2 ? 'r2' : 'oss',
    bucket,
    signingRegion: normalizedRegion,
    accessKeyId,
    accessKeySecret,
    endpoint: url.href.replace(/\/+$/, ''),
    pathPrefix: virtualHost ? '' : `/${bucket}`,
  };
}

export function s3Origin(env?: Env): string {
  const cfg = env ? s3ConfigOf(env) : null;
  if (!cfg) return '';
  try {
    return new URL(cfg.endpoint).origin;
  } catch {
    return '';
  }
}

const enc = new TextEncoder();

async function md5Base64(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('MD5', buf);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export interface S3Head {
  size: number;
  etag: string;
  uploaded: Date;
}

export interface S3Client {
  presignPut(key: string, expiresSec?: number): Promise<string>;
  presignGet(key: string, filename?: string, expiresSec?: number): Promise<string>;
  presignPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, contentType: string): Promise<void>;
  head(key: string): Promise<S3Head | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<{ key: string; uploaded: Date; size: number }[]>;
  initMultipart(key: string, contentType: string): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
}

export function createS3Client(cfg: S3Config): S3Client {
  const xmlTag = (xml: string, name: string): string =>
    new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

  return {
    presignPut: (key, expiresSec = 3600) => presignUrl(cfg, 'PUT', key, {}, expiresSec),
    presignGet: (key, filename, expiresSec = 3600) => {
      const query: Record<string, string> = {};
      if (filename) query['response-content-disposition'] = contentDisposition(filename);
      return presignUrl(cfg, 'GET', key, query, expiresSec);
    },
    presignPart: (key, uploadId, partNumber, expiresSec = 3600) =>
      presignUrl(cfg, 'PUT', key, { partNumber: String(partNumber), uploadId }, expiresSec),

    async put(key, body, contentType) {
      const raw = typeof body === 'string'
        ? enc.encode(body)
        : body instanceof ArrayBuffer
          ? new Uint8Array(body)
          : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const res = await signRequest(cfg, 'PUT', key, {}, { 'content-type': contentType }, copy.buffer);
      if (!res.ok) throw new Error(`S3 put failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },

    async head(key) {
      const res = await signRequest(cfg, 'HEAD', key, {}, {}, '');
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`S3 head failed: ${res.status}`);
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
        if (!res.ok) throw new Error(`S3 delete failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
        const body = await res.text();
        const err = /<Error>[\s\S]*?<Code>([^<]*)<\/Code>/.exec(body)?.[1];
        if (err) throw new Error(`S3 delete error: ${err}`);
      }
    },

    async list(prefix) {
      const out: { key: string; uploaded: Date; size: number }[] = [];
      let marker = '';
      for (;;) {
        const query: Record<string, string> = { prefix, 'max-keys': '1000' };
        if (marker) query.marker = marker;
        const res = await signRequest(cfg, 'GET', '', query, {}, '');
        if (!res.ok) throw new Error(`S3 list failed: ${res.status}`);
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
      if (!res.ok) throw new Error(`S3 initiate multipart failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
      const id = xmlTag(await res.text(), 'UploadId');
      if (!id) throw new Error('S3 initiate multipart: missing UploadId');
      return id;
    },

    async completeMultipart(key, uploadId, parts) {
      const xml = `<CompleteMultipartUpload>${parts
        .map(
          (p) =>
            `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>"${escapeXml(p.etag.replace(/^"|"$/g, ''))}"</ETag></Part>`,
        )
        .join('')}</CompleteMultipartUpload>`;
      const raw = enc.encode(xml);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const res = await signRequest(cfg, 'POST', key, { uploadId }, { 'content-type': 'application/xml' }, copy.buffer);
      const body = await res.text();
      if (!res.ok || /<Error>/.test(body)) throw new Error(`S3 complete multipart failed: ${res.status} ${body.slice(0, 200)}`);
      if (!xmlTag(body, 'ETag')) throw new Error('S3 complete multipart: missing ETag');
    },

    async abortMultipart(key, uploadId) {
      const res = await signRequest(cfg, 'DELETE', key, { uploadId }, {}, '');
      if (res.ok || res.status === 404) return;
      throw new Error(`S3 abort multipart failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    },
  };
}
