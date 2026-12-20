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
  customEnv?: Partial<Env>,
): Promise<Response> {
  const request = new Request(`https://example.com${path}`, init);
  const ctx = createExecutionContext();
  const mergedEnv = { ...(env as unknown as Env), ...(customEnv ?? {}) };
  const response = await worker.fetch(request, mergedEnv, ctx);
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

describe("Phase 7: Newsroom Intelligence & Formats (without audio)", () => {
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

    for (const prefix of ["cache:", "liveblog:", "poll:"]) {
      const listed = await env.CACHE_KV.list({ prefix });
      await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));
    }

    await seedDemoData(db, env.DB);
  });

  it("omits audio player from article pages and exposes NewsArticle schema + /news-sitemap.xml", async () => {
    const articleRes = await fetchWorker(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );
    expect(articleRes.status).toBe(200);
    const html = await articleRes.text();
    expect(html).not.toContain("Listen to this story");
    expect(html).toContain("https://schema.org/NewsArticle");
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');

    const newsSitemapRes = await fetchWorker("/news-sitemap.xml");
    expect(newsSitemapRes.status).toBe(200);
    expect(newsSitemapRes.headers.get("Content-Type")).toContain("application/xml");
    const xml = await newsSitemapRes.text();
    expect(xml).toContain("<news:news>");
    expect(xml).toContain("Edge-First Newsrooms");
  });

  it("supports Workers AI copilot endpoint when AI binding is present and handles missing binding", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "AI Editor",
      email: "ai-editor@example.com",
      slug: "ai-editor",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("ai-editor@example.com", "AdminPass123!");

    const noAiRes = await fetchWorker("/api/admin/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        action: "headlines",
        title: "Cloudflare Workers",
        contentText: "Edge computing reshapes newsrooms.",
      }),
    });
    expect(noAiRes.status).toBe(503);

    const mockAi = {
      run: async () => ({
        response: JSON.stringify([
          "Edge Publishing Takes Center Stage",
          "Inside Cloudflare's Global Newsroom Stack",
        ]),
      }),
    } as unknown as Ai;

    const okAiRes = await fetchWorker(
      "/api/admin/ai",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          action: "headlines",
          title: "Cloudflare Workers",
          contentText: "Edge computing reshapes newsrooms.",
        }),
      },
      { AI: mockAi },
    );
    expect(okAiRes.status).toBe(200);
    const aiJson = (await okAiRes.json()) as { headlines: string[] };
    expect(aiJson.headlines).toHaveLength(2);
  });

  it("supports Live Blog updates API and renders live timeline on article page", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Live Editor",
      email: "live-editor@example.com",
      slug: "live-editor",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const [article] = await db
      .select({ id: articles.id, slug: articles.slug })
      .from(articles)
      .where(eq(articles.status, "published"))
      .limit(1);

    const cookie = await loginAs("live-editor@example.com", "AdminPass123!");
    const addRes = await fetchWorker("/api/live-updates", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        articleId: article!.id,
        intent: "add",
        title: "Keynote Begins in Cairo",
        body: "Reporters are on site covering the opening remarks.",
        pinned: true,
      }),
    });
    expect(addRes.status).toBe(201);

    const articleRes = await fetchWorker(`/article/${article!.slug}`);
    expect(articleRes.status).toBe(200);
    const html = await articleRes.text();
    expect(html).toContain("Keynote Begins in Cairo");
    expect(html).toContain("Auto-refreshes every 15s");
  });

  it("renders /admin/calendar, KV reader polls, and PWA manifest", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Cal Editor",
      email: "cal-editor@example.com",
      slug: "cal-editor",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("cal-editor@example.com", "AdminPass123!");

    const calRes = await fetchWorker("/admin/calendar", {
      headers: { Cookie: cookie },
    });
    expect(calRes.status).toBe(200);
    expect(await calRes.text()).toContain("Editorial Calendar");

    const voteRes = await fetchWorker("/api/polls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pollId: "reader-poll-1", optionIndex: 0 }),
    });
    expect(voteRes.status).toBe(200);
    const voteJson = (await voteRes.json()) as {
      counts: Record<string, number>;
      total: number;
    };
    expect(voteJson.counts["0"]).toBe(1);
    expect(voteJson.total).toBe(1);

    const manifestRes = await fetchWorker("/manifest.webmanifest");
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get("Content-Type")).toContain("application/manifest+json");
    const manifestJson = (await manifestRes.json()) as {
      name: string;
      display: string;
    };
    expect(manifestJson.display).toBe("standalone");
    expect(manifestJson.name).toBe("EdgePress");
  });
});
