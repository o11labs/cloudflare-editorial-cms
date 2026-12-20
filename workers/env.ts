export interface Env {
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  CACHE_KV: KVNamespace;
  ASSETS?: Fetcher;
  AI?: Ai;
  SESSION_SECRET: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}
