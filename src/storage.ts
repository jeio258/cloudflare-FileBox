/** 存储层：全部 R2 读写。不涉及 D1 与 HTTP。 */

import { FILE_PREFIX, SESSION_PREFIX, THUMB_PREFIX, sessionKey, thumbKey } from './utils';

type R2PutBody = string | ArrayBuffer | ArrayBufferView | Blob | ReadableStream | null;

/** 写入文件主对象（文本整串、小文件缓冲、单请求流式共用同一存储入口） */
export async function putFileObject(
  bucket: R2Bucket,
  key: string,
  body: R2PutBody,
  meta: { contentType: string; filename: string },
): Promise<R2Object> {
  return bucket.put(key, body, {
    httpMetadata: { contentType: meta.contentType },
    customMetadata: { filename: meta.filename },
  });
}

export async function putThumbObject(bucket: R2Bucket, code: string, data: Uint8Array): Promise<void> {
  await bucket.put(thumbKey(code), data, {
    httpMetadata: { contentType: 'image/webp' },
  });
}

export async function readThumbObject(bucket: R2Bucket, code: string): Promise<R2ObjectBody | null> {
  return bucket.get(thumbKey(code));
}

export async function removeObject(bucket: R2Bucket, key: string): Promise<void> {
  await bucket.delete(key).catch(() => {});
}

/** 批量删除（1000 键/批，R2 单次上限） */
export async function removeObjects(bucket: R2Bucket, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    await bucket.delete(keys.slice(i, i + 1000));
  }
}

// ===================== R2 原生 multipart（分片上传直通） =====================
// 每片由调用方单独 uploadPart 进同一会话，etag 存 D1；complete 按 etag 收尾，
// 不再把分片读回 JS 重写。partNumber 从 1 起，非尾片长度必须一致（R2 约束）。

export async function createMultipartSession(
  bucket: R2Bucket,
  key: string,
  meta: { contentType: string; filename: string },
): Promise<string> {
  const mp = await bucket.createMultipartUpload(key, {
    httpMetadata: { contentType: meta.contentType },
    customMetadata: { filename: meta.filename },
  });
  return mp.uploadId;
}

/** 上传单片并返回 etag（complete 必须原样回传） */
export async function uploadMultipartPart(
  bucket: R2Bucket,
  key: string,
  uploadId: string,
  partNumber: number,
  data: ReadableStream | ArrayBuffer | ArrayBufferView,
): Promise<string> {
  const part = await bucket.resumeMultipartUpload(key, uploadId).uploadPart(partNumber, data);
  return part.etag;
}

export async function completeMultipartSession(
  bucket: R2Bucket,
  key: string,
  uploadId: string,
  parts: R2UploadedPart[],
): Promise<R2Object> {
  return bucket.resumeMultipartUpload(key, uploadId).complete(parts);
}

/** 中断会话；会话已完结/已中断时 R2 会报错，由调用方决定是否忽略 */
export async function abortMultipartSession(
  bucket: R2Bucket,
  key: string,
  uploadId: string,
): Promise<void> {
  await bucket.resumeMultipartUpload(key, uploadId).abort();
}

// ===================== 列举 =====================

/** 写入/覆盖会话登记对象（幂等） */
export async function putSessionRecord(
  bucket: R2Bucket,
  uploadId: string,
  record: SessionRecord,
): Promise<void> {
  await bucket.put(sessionKey(uploadId), JSON.stringify(record), {
    httpMetadata: { contentType: 'application/json' },
  });
}

export interface SessionRecord {
  r2UploadId: string;
  key: string;
  code: string;
}

export async function getSessionRecord(bucket: R2Bucket, uploadId: string): Promise<SessionRecord | null> {
  const obj = await bucket.get(sessionKey(uploadId));
  if (!obj) return null;
  try {
    const parsed = JSON.parse(await obj.text()) as Partial<SessionRecord>;
    if (
      typeof parsed.r2UploadId !== 'string' ||
      !parsed.r2UploadId ||
      typeof parsed.key !== 'string' ||
      !parsed.key ||
      typeof parsed.code !== 'string' ||
      !parsed.code
    ) {
      return null;
    }
    return { r2UploadId: parsed.r2UploadId, key: parsed.key, code: parsed.code };
  } catch {
    return null;
  }
}

export async function removeSessionRecord(bucket: R2Bucket, uploadId: string): Promise<void> {
  await bucket.delete(sessionKey(uploadId)).catch(() => {});
}

/** 按前缀 cursor 翻页列出对象，避免只扫首页漏掉字典序靠后的 key */
async function listObjectsByPrefix(bucket: R2Bucket, prefix: string): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor });
    objects.push(...listed.objects);
    cursor = listed.truncated && listed.cursor ? listed.cursor : undefined;
  } while (cursor);
  return objects;
}

export function listSessionRecords(bucket: R2Bucket): Promise<R2Object[]> {
  return listObjectsByPrefix(bucket, SESSION_PREFIX);
}

export function listFileObjects(bucket: R2Bucket): Promise<R2Object[]> {
  return listObjectsByPrefix(bucket, FILE_PREFIX);
}

export function listThumbObjects(bucket: R2Bucket): Promise<R2Object[]> {
  return listObjectsByPrefix(bucket, THUMB_PREFIX);
}
