import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../../app/db/client";
import {
  articleCategories,
  articles,
  articleTags,
  categories,
  comments,
  homepageBlocks,
  media,
  menuItems,
  menus,
  pages,
  sessions,
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
import { hashPassword } from "../../app/lib/auth.server";
import { seedDemoData } from "../../app/services/seed.server";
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

async function fetchWorker(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(`https://example.com${path}`, init);
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env as unknown as Env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

async function loginAs(email: string, password: string): Promise<string> {
  const form = new FormData();
  form.set("email", email);
  form.set("password", password);
  const res = await fetchWorker("/admin/login", {
    method: "POST",
    body: form,
  });
  expect(res.status).toBe(302);
  const setCookie = res.headers.get("Set-Cookie") ?? "";
  const match = setCookie.match(/cms_session=[^;]+/);
  if (!match) throw new Error(`Missing session cookie: ${setCookie}`);
  return match[0];
}

describe("Phase 6: Site Control Center & Governance", () => {
  beforeAll(async () => {
    for (const stmt of splitSqlStatements(migrationSql)) {
      await env.DB.prepare(stmt).run();
    }
  });

  beforeEach(async () => {
    const db = getDb(env.DB);
    await env.DB.prepare("DELETE FROM articles_fts").run();
    await db.delete(comments);
    await db.delete(articleTags);
    await db.delete(articleCategories);
    await db.delete(articles);
    await db.delete(categories);
    await db.delete(tags);
    await db.delete(pages);
    await db.delete(menuItems);
    await db.delete(menus);
    await db.delete(homepageBlocks);
    await db.delete(media);
    await db.delete(siteSettings);
    await db.delete(sessions);
    await db.delete(users);

    const cacheKeys = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(cacheKeys.keys.map((k) => env.CACHE_KV.delete(k.name)));

    await seedDemoData(db, env.DB);
  });

  it("saves announcement banner, analytics, copyright, and renders them publicly", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Control Admin",
      email: "phase6-admin@example.com",
      slug: "control-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("phase6-admin@example.com", "AdminPass123!");
    const form = new FormData();
    form.set("intent", "save");
    form.set("title", "Al-Horriya Dispatch");
    form.set("tagline", "Independent bilingual journalism built for the edge.");
    form.set("locale", "en");
    form.set("direction", "ltr");
    form.set("contactEmail", "newsroom@horriya.example");
    form.set("copyrightText", "© 2026 Al-Horriya Media Group.");
    form.set("announcementPresent", "1");
    form.set("announcementEnabled", "on");
    form.set("announcementText", "Live Special Coverage: Edge Publishing 2026");
    form.set("announcementLinkUrl", "/category/technology");
    form.set("announcementTone", "breaking");
    form.set("featuresPresent", "1");
    form.set("enableComments", "on");
    form.set("enableReactions", "on");
    form.set("enableAudioPlayer", "on");
    form.set("enableSearchShortcut", "on");
    form.set("enableNewsletter", "on");
    form.set("showReadingTime", "on");
    form.set("showViewCounts", "on");
    form.set("commentsModerationMode", "auto");
    form.set("googleSiteVerification", "verify-token-xyz");
    form.set("cloudflareWebAnalyticsToken", "cf-beacon-abc123");
    form.set("maintenancePresent", "1");

    const saveRes = await fetchWorker("/admin/settings", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(saveRes.status).toBe(200);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain("Live Special Coverage: Edge Publishing 2026");
    expect(html).toContain("newsroom@horriya.example");
    expect(html).toContain("© 2026 Al-Horriya Media Group.");
    expect(html).toContain("verify-token-xyz");
    expect(html).toContain("cf-beacon-abc123");
  });

  it("enforces manual comment moderation and comment disable toggle", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Mod Admin",
      email: "mod-admin@example.com",
      slug: "mod-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const [article] = await db
      .select({ id: articles.id })
      .from(articles)
      .where(eq(articles.status, "published"))
      .limit(1);

    const cookie = await loginAs("mod-admin@example.com", "AdminPass123!");

    // Enable manual moderation
    const modForm = new FormData();
    modForm.set("intent", "save");
    modForm.set("title", "Al-Horriya Dispatch");
    modForm.set("featuresPresent", "1");
    modForm.set("enableComments", "on");
    modForm.set("commentsModerationMode", "manual");
    await fetchWorker("/admin/settings", {
      method: "POST",
      headers: { Cookie: cookie },
      body: modForm,
    });

    const pendingRes = await fetchWorker("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articleId: article!.id,
        authorName: "Guest Reader",
        authorEmail: "guest@example.com",
        content: "Waiting for approval.",
      }),
    });
    expect(pendingRes.status).toBe(201);
    const pendingJson = (await pendingRes.json()) as {
      pendingModeration: boolean;
    };
    expect(pendingJson.pendingModeration).toBe(true);

    // Public list should not include pending comments yet
    const listRes = await fetchWorker(`/api/comments?articleId=${article!.id}`);
    const listJson = (await listRes.json()) as { total: number };
    expect(listJson.total).toBe(0);

    // Disable comments globally
    const disableForm = new FormData();
    disableForm.set("intent", "save");
    disableForm.set("title", "Al-Horriya Dispatch");
    disableForm.set("featuresPresent", "1");
    await fetchWorker("/admin/settings", {
      method: "POST",
      headers: { Cookie: cookie },
      body: disableForm,
    });

    const blockedRes = await fetchWorker("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articleId: article!.id,
        authorName: "Guest Reader",
        authorEmail: "guest@example.com",
        content: "Should be blocked.",
      }),
    });
    expect(blockedRes.status).toBe(403);
  });

  it("shows maintenance screen for public visitors while allowing staff to bypass", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Maint Admin",
      email: "maint-admin@example.com",
      slug: "maint-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("maint-admin@example.com", "AdminPass123!");
    const form = new FormData();
    form.set("intent", "save");
    form.set("title", "Al-Horriya Dispatch");
    form.set("maintenancePresent", "1");
    form.set("maintenanceEnabled", "on");
    form.set("maintenanceMessage", "Upgrading our edge database cluster.");
    await fetchWorker("/admin/settings", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });

    const publicRes = await fetchWorker("/");
    expect(publicRes.status).toBe(200);
    const publicHtml = await publicRes.text();
    expect(publicHtml).toContain("Scheduled Maintenance");
    expect(publicHtml).toContain("Upgrading our edge database cluster.");

    const staffRes = await fetchWorker("/", { headers: { Cookie: cookie } });
    expect(staffRes.status).toBe(200);
    const staffHtml = await staffRes.text();
    expect(staffHtml).toContain("Edge-First Newsrooms");
  });
});
