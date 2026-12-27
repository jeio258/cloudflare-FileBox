import { FILE_PREFIX, SESSION_PREFIX, THUMB_PREFIX, sessionKey, thumbKey } from './utils';

type R2PutBody = string | ArrayBuffer | ArrayBufferView | Blob | ReadableStream | null;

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

export async function removeObjects(bucket: R2Bucket, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    await bucket.delete(keys.slice(i, i + 1000));
  }
}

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

export async function abortMultipartSession(
  bucket: R2Bucket,
  key: string,
  uploadId: string,
): Promise<void> {
  await bucket.resumeMultipartUpload(key, uploadId).abort();
}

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
