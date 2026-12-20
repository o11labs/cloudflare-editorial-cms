import type { Env } from "../../workers/env";

const encoder = new TextEncoder();
const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;
const KV_SECRET_KEY = "preview:hmac_secret";

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

export async function resolvePreviewSecret(
  env: Pick<Env, "SESSION_SECRET" | "CACHE_KV">,
): Promise<string> {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length > 0) {
    return env.SESSION_SECRET.trim();
  }
  const existing = await env.CACHE_KV.get(KV_SECRET_KEY);
  if (existing && existing.length >= 32) {
    return existing;
  }
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const generated = bytesToHex(bytes);
  await env.CACHE_KV.put(KV_SECRET_KEY, generated);
  return generated;
}

export async function createPreviewToken(
  articleId: number,
  secret: string,
  ttlSeconds = DEFAULT_TTL_SECONDS,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sigHex = await signPayload(`${articleId}.${exp}`, secret);
  return `${exp}.${sigHex}`;
}

export async function verifyPreviewToken(
  token: string | null | undefined,
  articleId: number,
  secret: string,
): Promise<boolean> {
  if (!token || !Number.isInteger(articleId) || articleId <= 0) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const expStr = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(sigHex)) {
    return false;
  }

  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expected = await signPayload(`${articleId}.${exp}`, secret);
  return timingSafeEqualString(sigHex.toLowerCase(), expected.toLowerCase());
}
