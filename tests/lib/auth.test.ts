import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../../app/db/client";
import { sessions, users } from "../../app/db/schema";
import {
  createSession,
  destroySession,
  getSessionUser,
  hashPassword,
  hasAnyUsers,
  requireAuth,
  verifyPassword,
  verifyTurnstile,
} from "../../app/lib/auth.server";
import migrationSql from "../../drizzle/0001_init.sql?raw";
import worker from "../../workers/app";
import type { Env } from "../../workers/env";

function splitSqlStatements(rawSql: string): string[] {
  return rawSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

function extractCookiePair(setCookieHeader: string): string {
  return setCookieHeader.split(";")[0] ?? "";
}

describe("WebCrypto authentication, sessions, and RBAC guards", () => {
  const typedEnv = env as unknown as Env;

  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });

  beforeEach(async () => {
    const db = getDb(env.DB);
    await db.delete(sessions);
    await db.delete(users);
  });

  it("hashes and verifies passwords with PBKDF2-SHA256", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    expect(hash).toMatch(/^pbkdf2_sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);

    await expect(
      verifyPassword("correct-horse-battery-staple", hash),
    ).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", hash)).resolves.toBe(false);
    await expect(verifyPassword("anything", "invalid-format")).resolves.toBe(
      false,
    );
  });

  it("checks whether any users exist with hasAnyUsers", async () => {
    const db = getDb(env.DB);
    await expect(hasAnyUsers(db)).resolves.toBe(false);

    await db.insert(users).values({
      email: "first@example.com",
      name: "First User",
      slug: "first-user",
      passwordHash: await hashPassword("password123"),
      role: "admin",
    });

    await expect(hasAnyUsers(db)).resolves.toBe(true);
  });

  it("creates, reads, and destroys signed HTTP-only sessions", async () => {
    const db = getDb(env.DB);
    const [inserted] = await db
      .insert(users)
      .values({
        email: "editor@example.com",
        name: "Nadia Editor",
        slug: "nadia-editor",
        passwordHash: await hashPassword("secret-pass-123"),
        role: "editor",
      })
      .returning();

    const { cookie } = await createSession(
      db,
      inserted.id,
      typedEnv.SESSION_SECRET,
    );

    expect(cookie).toContain("cms_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const cookiePair = extractCookiePair(cookie);
    const authedReq = new Request("http://localhost/admin", {
      headers: { Cookie: cookiePair },
    });

    const sessionUser = await getSessionUser(authedReq, typedEnv);
    expect(sessionUser).toEqual({
      id: inserted.id,
      email: "editor@example.com",
      name: "Nadia Editor",
      slug: "nadia-editor",
      role: "editor",
    });

    // Tampered cookie is rejected
    const tamperedReq = new Request("http://localhost/admin", {
      headers: { Cookie: `${cookiePair}tampered` },
    });
    await expect(getSessionUser(tamperedReq, typedEnv)).resolves.toBeNull();

    // Destroy session invalidates DB row and returns expired cookie
    const destroyed = await destroySession(
      db,
      authedReq,
      typedEnv.SESSION_SECRET,
    );
    expect(destroyed.cookie).toContain("cms_session=");
    expect(destroyed.cookie).toContain("Max-Age=0");

    await expect(getSessionUser(authedReq, typedEnv)).resolves.toBeNull();
  });

  it("rejects expired sessions and inactive users", async () => {
    const db = getDb(env.DB);
    const [user] = await db
      .insert(users)
      .values({
        email: "inactive@example.com",
        name: "Inactive User",
        slug: "inactive-user",
        passwordHash: await hashPassword("password123"),
        role: "author",
      })
      .returning();

    const { cookie } = await createSession(
      db,
      user.id,
      typedEnv.SESSION_SECRET,
    );
    const authedReq = new Request("http://localhost/admin", {
      headers: { Cookie: extractCookiePair(cookie) },
    });

    // Deactivate user
    await db
      .update(users)
      .set({ isActive: false })
      .where(eq(users.id, user.id));
    await expect(getSessionUser(authedReq, typedEnv)).resolves.toBeNull();

    // Reactivate user, then expire session
    await db
      .update(users)
      .set({ isActive: true })
      .where(eq(users.id, user.id));
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.userId, user.id));
    await expect(getSessionUser(authedReq, typedEnv)).resolves.toBeNull();
  });

  it("enforces authentication and role checks in requireAuth", async () => {
    const unauthReq = new Request("http://localhost/admin");
    let caught: unknown;
    try {
      await requireAuth(unauthReq, typedEnv);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Response);
    expect((caught as Response).status).toBe(401);

    const db = getDb(env.DB);
    const [author] = await db
      .insert(users)
      .values({
        email: "author@example.com",
        name: "Tariq Author",
        slug: "tariq-author",
        passwordHash: await hashPassword("author-pass-123"),
        role: "author",
      })
      .returning();

    const { cookie } = await createSession(
      db,
      author.id,
      typedEnv.SESSION_SECRET,
    );
    const authorReq = new Request("http://localhost/admin", {
      headers: { Cookie: extractCookiePair(cookie) },
    });

    const authed = await requireAuth(authorReq, typedEnv);
    expect(authed.role).toBe("author");

    let forbidden: unknown;
    try {
      await requireAuth(authorReq, typedEnv, ["admin"]);
    } catch (err) {
      forbidden = err;
    }
    expect(forbidden).toBeInstanceOf(Response);
    expect((forbidden as Response).status).toBe(403);
  });

  it("handles verifyTurnstile when secret is unset or token is missing", async () => {
    await expect(verifyTurnstile(null, undefined)).resolves.toBe(true);
    await expect(verifyTurnstile(null, "turnstile-secret")).resolves.toBe(
      false,
    );
    await expect(verifyTurnstile("", "turnstile-secret")).resolves.toBe(false);
  });

  it("supports /admin/setup, /admin/login, and /admin/logout route flows", async () => {
    const db = getDb(env.DB);

    // /admin/login redirects to /admin/setup when no users exist
    {
      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/login"),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin/setup");
    }

    // POST /admin/setup creates initial admin and sets session cookie
    let sessionCookie = "";
    {
      const form = new FormData();
      form.set("name", "Site Admin");
      form.set("email", "admin@example.com");
      form.set("password", "supersecret123");

      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/setup", {
          method: "POST",
          body: form,
        }),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin");
      const setCookie = res.headers.get("Set-Cookie") ?? "";
      expect(setCookie).toContain("cms_session=");
      sessionCookie = extractCookiePair(setCookie);
    }

    // /admin/setup redirects to /admin/login once a user exists
    {
      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/setup"),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin/login");
    }

    // /admin/login redirects to /admin when already logged in
    {
      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/login", {
          headers: { Cookie: sessionCookie },
        }),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin");
    }

    // POST /admin/logout destroys session and redirects to /admin/login
    {
      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/logout", {
          method: "POST",
          headers: { Cookie: sessionCookie },
        }),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin/login");
      expect(res.headers.get("Set-Cookie")).toContain("Max-Age=0");
    }

    // Verify user is logged out now
    const remainingSessions = await db.select().from(sessions);
    expect(remainingSessions).toHaveLength(0);

    // POST /admin/login with wrong password returns 401
    {
      const form = new FormData();
      form.set("email", "admin@example.com");
      form.set("password", "wrongpassword");

      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/login", {
          method: "POST",
          body: form,
        }),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(401);
    }

    // POST /admin/login with valid credentials succeeds
    {
      const form = new FormData();
      form.set("email", "admin@example.com");
      form.set("password", "supersecret123");

      const ctx = createExecutionContext();
      const res = await worker.fetch(
        new Request("http://localhost/admin/login", {
          method: "POST",
          body: form,
        }),
        typedEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);
      expect(res.status).toBe(302);
      expect(res.headers.get("Location")).toBe("/admin");
      expect(res.headers.get("Set-Cookie")).toContain("cms_session=");
    }
  });
});
