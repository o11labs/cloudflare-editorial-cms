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
import { getTheme, listThemes } from "../../app/themes/registry";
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

describe("Phase 8: Admin-Only Language, Pluggable Themes & Post Formats", () => {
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

    for (const prefix of ["cache:", "article:display:"]) {
      const listed = await env.CACHE_KV.list({ prefix });
      await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));
    }

    await seedDemoData(db, env.DB);
  });

  it("removes language switcher UI from public pages", async () => {
    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).not.toContain("/api/locale?locale=");
    expect(html).not.toContain("Edition language");
  });

  it("exposes WordPress-style theme registry and applies activeTheme + customCss from /admin/appearance", async () => {
    const themes = listThemes();
    expect(themes.map((t) => t.id)).toEqual([
      "modern-magazine",
      "noir-press",
      "minimal-journal",
    ]);
    expect(getTheme("editorial-magazine").id).toBe("modern-magazine");

    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Theme Admin",
      email: "theme-admin@example.com",
      slug: "theme-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("theme-admin@example.com", "AdminPass123!");

    const form = new FormData();
    form.set("intent", "save_appearance");
    form.set("activeTheme", "noir-press");
    form.set("preset", "noir-press");
    form.set("primaryColor", "#0f172a");
    form.set("accentColor", "#d97706");
    form.set("locale", "en");
    form.set("direction", "ltr");
    form.set("customCss", ".prose-editorial { letter-spacing: 0.01em; }");

    const saveRes = await fetchWorker("/admin/appearance", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(saveRes.status).toBe(200);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain('data-theme-preset="noir-press"');
    expect(html).toContain('<style id="cms-custom-css">');
    expect(html).toContain(".prose-editorial { letter-spacing: 0.01em; }");
  });

  it("saves and renders post formats, post header types, review scorecard, and prev/next navigation", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Format Admin",
      email: "format-admin@example.com",
      slug: "format-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("format-admin@example.com", "AdminPass123!");

    const [article] = await db
      .select()
      .from(articles)
      .where(eq(articles.slug, "edge-first-newsrooms-cloudflare-workers"))
      .limit(1);
    expect(article).toBeDefined();

    const form = new FormData();
    form.set("intent", "save");
    form.set("title", article!.title);
    form.set("slug", article!.slug);
    form.set("contentJson", article!.contentJson);
    form.set("contentHtml", article!.contentHtml);
    form.set("status", "published");
    form.set("postFormat", "review-scorecard");
    form.set("postHeader", "full-bleed-hero");
    form.set("reviewScore", "9.5");
    form.set("reviewPros", "Zero cold starts\nGlobal edge caching");
    form.set("reviewCons", "Requires Cloudflare setup");

    const saveRes = await fetchWorker(`/admin/articles/${article!.id}`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(saveRes.status).toBe(302);

    const publicRes = await fetchWorker(`/article/${article!.slug}`);
    expect(publicRes.status).toBe(200);
    const html = await publicRes.text();
    expect(html).toContain('data-post-header="full-bleed-hero"');
    expect(html).toContain('data-post-format="review-scorecard"');
    expect(html).toContain("Editorial Scorecard");
    expect(html).toContain("9.5 / 10");
    expect(html).toContain("Zero cold starts");
    expect(html).toContain("Previous Story");
  });
});
