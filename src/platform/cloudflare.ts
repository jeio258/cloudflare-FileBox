import type { Env, R2BucketLike } from '../types';
import { fromD1Binding, type D1Binding } from '../d1-binding';

export interface CloudflareBindings {
  DB: D1Binding;
  FILE_STORE?: R2BucketLike;
  ADMIN_PASSWORD?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  S3_ENDPOINT?: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_ACCESS_KEY_SECRET?: string;
  CF_API_TOKEN?: string;
}

export interface CloudflareExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export function cloudflareEnv(bindings: CloudflareBindings): Env {
  return {
    DB: fromD1Binding(bindings.DB),
    FILE_STORE: bindings.FILE_STORE,
    ADMIN_PASSWORD: bindings.ADMIN_PASSWORD,
    TURNSTILE_SITE_KEY: bindings.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET: bindings.TURNSTILE_SECRET,
    S3_ENDPOINT: bindings.S3_ENDPOINT,
    S3_BUCKET: bindings.S3_BUCKET,
    S3_REGION: bindings.S3_REGION,
    S3_ACCESS_KEY_ID: bindings.S3_ACCESS_KEY_ID,
    S3_ACCESS_KEY_SECRET: bindings.S3_ACCESS_KEY_SECRET,
    CF_API_TOKEN: bindings.CF_API_TOKEN,
  };
}
