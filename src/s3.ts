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

export interface StoredHead {
  size: number;
  etag: string;
  uploaded: Date;
}

export interface S3Client {
  presignPut(key: string): Promise<string>;
  presignGet(key: string, filename?: string): Promise<string>;
  presignPart(key: string, uploadId: string, partNumber: number): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, contentType: string): Promise<void>;
  head(key: string): Promise<StoredHead | null>;
  delete(keys: string[]): Promise<void>;
  initMultipart(key: string, contentType: string): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
}

const enc = new TextEncoder();
const PRESIGN_TTL_SEC = 3600;

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15,
  21, 6, 10, 15, 21,
];

const MD5_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

function md5Base64(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const len = bytes.byteLength;
  const paddedLen = (((len + 8) >>> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(bytes);
  msg[len] = 0x80;
  const view = new DataView(msg.buffer);
  const bitLen = len * 8;
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);
  const words = new Uint32Array(16);
  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true);
    let aa = a;
    let bb = b;
    let cc = c;
    let dd = d;
    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (bb & cc) | (~bb & dd);
        g = i;
      } else if (i < 32) {
        f = (dd & bb) | (~dd & cc);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = bb ^ cc ^ dd;
        g = (3 * i + 5) % 16;
      } else {
        f = cc ^ (bb | ~dd);
        g = (7 * i) % 16;
      }
      const sum = (aa + f + MD5_K[i] + words[g]) >>> 0;
      const shift = MD5_SHIFTS[i];
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      const next = (bb + rotated) >>> 0;
      aa = dd;
      dd = cc;
      cc = bb;
      bb = next;
    }
    a = (a + aa) >>> 0;
    b = (b + bb) >>> 0;
    c = (c + cc) >>> 0;
    d = (d + dd) >>> 0;
  }
  const digest = new Uint8Array(16);
  const dv = new DataView(digest.buffer);
  dv.setUint32(0, a, true);
  dv.setUint32(4, b, true);
  dv.setUint32(8, c, true);
  dv.setUint32(12, d, true);
  let binary = '';
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function toBuffer(body: string | ArrayBuffer | ArrayBufferView): ArrayBuffer {
  const raw =
    typeof body === 'string'
      ? enc.encode(body)
      : body instanceof ArrayBuffer
        ? new Uint8Array(body)
        : new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  return copy.buffer;
}

export function createS3Client(cfg: S3Config): S3Client {
  const xmlTag = (xml: string, name: string): string =>
    new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? '';

  return {
    presignPut: (key) => presignUrl(cfg, 'PUT', key, {}, PRESIGN_TTL_SEC),

    presignGet: (key, filename) => {
      const query: Record<string, string> = {};
      if (filename) query['response-content-disposition'] = contentDisposition(filename);
      return presignUrl(cfg, 'GET', key, query, PRESIGN_TTL_SEC);
    },

    presignPart: (key, uploadId, partNumber) =>
      presignUrl(cfg, 'PUT', key, { partNumber: String(partNumber), uploadId }, PRESIGN_TTL_SEC),

    async put(key, body, contentType) {
      const res = await signRequest(cfg, 'PUT', key, {}, { 'content-type': contentType }, toBuffer(body));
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
        const payload = toBuffer(xml);
        const headers = { 'content-type': 'application/xml', 'content-md5': md5Base64(payload) };
        const res = await signRequest(cfg, 'POST', '', { delete: '' }, headers, payload);
        if (!res.ok) throw new Error(`S3 delete failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
        const body = await res.text();
        const err = /<Error>[\s\S]*?<Code>([^<]*)<\/Code>/.exec(body)?.[1];
        if (err) throw new Error(`S3 delete error: ${err}`);
      }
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
      const res = await signRequest(
        cfg,
        'POST',
        key,
        { uploadId },
        { 'content-type': 'application/xml' },
        toBuffer(xml),
      );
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
