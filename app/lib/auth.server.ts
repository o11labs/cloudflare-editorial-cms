import { and, eq, gt } from "drizzle-orm";
import { type Database, getDb } from "~/db/client";
import { sessions, type UserRole, users } from "~/db/schema";
import type { Env } from "../../workers/env";

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;
const SESSION_TOKEN_BYTES = 32;
const SESSION_COOKIE_NAME = "cms_session";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const encoder = new TextEncoder();

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  slug: string;
  role: UserRole;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function derivePbkdf2(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  bits: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    bits,
  );
  return new Uint8Array(derived);
}

/**
 * Hash a plaintext password using WebCrypto PBKDF2-SHA256 with a random 16-byte salt.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const derived = await derivePbkdf2(
    password,
    salt,
    PBKDF2_ITERATIONS,
    HASH_BITS,
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Verify a plaintext password against a stored PBKDF2-SHA256 hash using constant-time comparison.
 */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") {
    return false;
  }

  const iterations = Number(parts[1]);
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > PBKDF2_ITERATIONS
  ) {
    return false;
  }

  const salt = hexToBytes(parts[2] ?? "");
  const expectedHash = hexToBytes(parts[3] ?? "");
  if (!salt || !expectedHash || salt.length === 0 || expectedHash.length === 0) {
    return false;
  }

  const derived = await derivePbkdf2(
    password,
    salt,
    iterations,
    expectedHash.length * 8,
  );
  return timingSafeEqual(derived, expectedHash);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function importHmacKey(
  secret: string,
  usage: ("sign" | "verify")[],
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usage,
  );
}

async function signSessionToken(token: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(token),
  );
  return `${token}.${bytesToHex(new Uint8Array(signature))}`;
}

async function verifySessionToken(
  signedValue: string,
  secret: string,
): Promise<string | null> {
  const parts = signedValue.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [token, sigHex] = parts;
  if (!token || !sigHex) {
    return null;
  }
  const signature = hexToBytes(sigHex);
  if (!signature) {
    return null;
  }
  const key = await importHmacKey(secret, ["verify"]);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(token),
  );
  return valid ? token : null;
}

function parseCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

function buildSessionCookie(
  value: string,
  maxAge: number,
  secure = false,
): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

/**
 * Create a new database-backed session and return the signed HTTP-only Set-Cookie header value.
 */
export async function createSession(
  db: Database,
  userId: number,
  secret: string,
  options?: { secure?: boolean },
): Promise<{ cookie: string }> {
  if (!secret) {
    throw new Error("SESSION_SECRET is required to create a session");
  }

  const token = bytesToHex(
    crypto.getRandomValues(new Uint8Array(SESSION_TOKEN_BYTES)),
  );
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  const signed = await signSessionToken(token, secret);
  return {
    cookie: buildSessionCookie(signed, SESSION_TTL_SECONDS, options?.secure),
  };
}

/**
 * Delete the current session row from D1 if valid and return an expired Set-Cookie header value.
 */
export async function destroySession(
  db: Database,
  request: Request,
  secret: string,
): Promise<{ cookie: string }> {
  const rawCookie = parseCookie(
    request.headers.get("Cookie"),
    SESSION_COOKIE_NAME,
  );
  if (rawCookie && secret) {
    const token = await verifySessionToken(rawCookie, secret);
    if (token) {
      const tokenHash = await sha256Hex(token);
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    }
  }

  const isHttps = new URL(request.url).protocol === "https:";
  return {
    cookie: buildSessionCookie("", 0, isHttps),
  };
}

/**
 * Resolve the authenticated active user from the request's signed session cookie, or null.
 */
export async function getSessionUser(
  request: Request,
  env: Env,
): Promise<SessionUser | null> {
  if (!env.SESSION_SECRET) {
    return null;
  }

  const rawCookie = parseCookie(
    request.headers.get("Cookie"),
    SESSION_COOKIE_NAME,
  );
  if (!rawCookie) {
    return null;
  }

  const token = await verifySessionToken(rawCookie, env.SESSION_SECRET);
  if (!token) {
    return null;
  }

  const tokenHash = await sha256Hex(token);
  const db = getDb(env.DB);
  const now = new Date();

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      slug: users.slug,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, now),
        eq(users.isActive, true),
      ),
    )
    .limit(1);

  return user ?? null;
}

/**
 * Require an authenticated user (and optionally one of the allowed roles), throwing 401/403 Responses.
 */
export async function requireAuth(
  request: Request,
  env: Env,
  allowedRoles?: UserRole[],
): Promise<SessionUser> {
  const user = await getSessionUser(request, env);
  if (!user) {
    throw new Response("Unauthorized", { status: 401 });
  }
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    throw new Response("Forbidden", { status: 403 });
  }
  return user;
}

/**
 * Check whether at least one user account exists in D1.
 */
export async function hasAnyUsers(db: Database): Promise<boolean> {
  const rows = await db.select({ id: users.id }).from(users).limit(1);
  return rows.length > 0;
}

/**
 * Verify a Cloudflare Turnstile token when TURNSTILE_SECRET_KEY is configured.
 */
export async function verifyTurnstile(
  token: string | null,
  secret?: string,
  ip?: string | null,
): Promise<boolean> {
  if (!secret) {
    return true;
  }
  if (!token) {
    return false;
  }

  try {
    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", token);
    if (ip) {
      body.set("remoteip", ip);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
    });
    if (!res.ok) {
      return false;
    }

    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}
