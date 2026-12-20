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
import {
  createPreviewToken,
  resolvePreviewSecret,
} from "../../app/lib/preview-token.server";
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

describe("Phase 5 upgrades", () => {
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

    const reactionKeys = await env.CACHE_KV.list({ prefix: "reactions:" });
    await Promise.all(reactionKeys.keys.map((k) => env.CACHE_KV.delete(k.name)));
    const cacheKeys = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(cacheKeys.keys.map((k) => env.CACHE_KV.delete(k.name)));

    await seedDemoData(db, env.DB);
  });

  it("GET /api/search supports trending mode and FTS5 query mode", async () => {
    const trendingRes = await fetchWorker("/api/search?locale=en");
    expect(trendingRes.status).toBe(200);
    const trendingJson = (await trendingRes.json()) as {
      mode: string;
      items: Array<{ title: string; slug: string }>;
    };
    expect(trendingJson.mode).toBe("trending");
    expect(trendingJson.items.length).toBeGreaterThan(0);

    const searchRes = await fetchWorker("/api/search?q=Cloudflare&locale=en");
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      mode: string;
      items: Array<{ title: string; slug: string }>;
    };
    expect(searchJson.mode).toBe("search");
    expect(
      searchJson.items.some((item) => item.title.includes("Edge-First Newsrooms")),
    ).toBe(true);
  });

  it("handles KV story reactions increment, decrement, and validation", async () => {
    const db = getDb(env.DB);
    const [article] = await db
      .select({ id: articles.id })
      .from(articles)
      .where(eq(articles.status, "published"))
      .limit(1);
    expect(article).toBeDefined();

    const invalidRes = await fetchWorker(`/api/articles/${article!.id}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "unknown", delta: 1 }),
    });
    expect(invalidRes.status).toBe(400);

    const incRes = await fetchWorker(`/api/articles/${article!.id}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "insightful", delta: 1 }),
    });
    expect(incRes.status).toBe(200);
    const incJson = (await incRes.json()) as {
      counts: { insightful: number };
    };
    expect(incJson.counts.insightful).toBe(1);

    const getRes = await fetchWorker(`/api/articles/${article!.id}/reactions`);
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      counts: { insightful: number };
    };
    expect(getJson.counts.insightful).toBe(1);

    const decRes = await fetchWorker(`/api/articles/${article!.id}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "insightful", delta: -1 }),
    });
    expect(decRes.status).toBe(200);
    const decJson = (await decRes.json()) as {
      counts: { insightful: number };
    };
    expect(decJson.counts.insightful).toBe(0);
  });

  it("supports comment creation and upvoting", async () => {
    const db = getDb(env.DB);
    const [article] = await db
      .select({ id: articles.id })
      .from(articles)
      .where(eq(articles.status, "published"))
      .limit(1);
    expect(article).toBeDefined();

    const createRes = await fetchWorker("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        articleId: article!.id,
        authorName: "Sara Reader",
        authorEmail: "sara@example.com",
        content: "Great reporting on edge architecture!",
      }),
    });
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      comment: { id: number; likesCount: number };
    };
    expect(createdJson.comment.likesCount).toBe(0);

    const upvoteRes = await fetchWorker("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        intent: "upvote",
        commentId: createdJson.comment.id,
        delta: 1,
      }),
    });
    expect(upvoteRes.status).toBe(200);
    const upvoteJson = (await upvoteRes.json()) as {
      likesCount: number;
    };
    expect(upvoteJson.likesCount).toBe(1);

    const listRes = await fetchWorker(`/api/comments?articleId=${article!.id}`);
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      tree: Array<{ id: number; likesCount: number }>;
    };
    expect(listJson.tree.find((c) => c.id === createdJson.comment.id)?.likesCount).toBe(1);
  });

  it("serves signed draft previews with noindex and rejects invalid tokens", async () => {
    const db = getDb(env.DB);
    const [author] = await db.select({ id: users.id }).from(users).limit(1);
    const [draft] = await db
      .insert(articles)
      .values({
        title: "Confidential Embargoed Investigation",
        slug: "confidential-embargoed-investigation",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: "<p>Embargoed draft body text.</p>",
        status: "draft",
        authorId: author!.id,
        readingTimeMin: 1,
      })
      .returning();

    const badRes = await fetchWorker(`/preview/${draft!.id}?token=12345.deadbeef`);
    expect(badRes.status).toBe(403);

    const secret = await resolvePreviewSecret(env as unknown as Env);
    const token = await createPreviewToken(draft!.id, secret);
    const okRes = await fetchWorker(`/preview/${draft!.id}?token=${token}`);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Robots-Tag")).toContain("noindex");
    const html = await okRes.text();
    expect(html).toContain("Confidential Embargoed Investigation");
    expect(html).toContain("Confidential Draft Preview");
  });

  it("allows admins to update author bio via /admin/users and renders it on /author/:slug", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    const [admin] = await db
      .insert(users)
      .values({
        name: "Editorial Admin",
        email: "phase5-admin@example.com",
        slug: "editorial-admin",
        passwordHash,
        role: "admin",
        isActive: true,
      })
      .returning();

    const cookie = await loginAs("phase5-admin@example.com", "AdminPass123!");
    const form = new FormData();
    form.set("intent", "update_profile");
    form.set("id", String(admin!.id));
    form.set("name", "Editorial Chief");
    form.set("bio", "Senior technology editor covering Cloudflare and edge AI.");

    const postRes = await fetchWorker("/admin/users", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(postRes.status).toBe(200);

    const authorPageRes = await fetchWorker(`/author/${admin!.slug}`);
    expect(authorPageRes.status).toBe(200);
    const html = await authorPageRes.text();
    expect(html).toContain("Editorial Chief");
    expect(html).toContain("Senior technology editor covering Cloudflare and edge AI.");
  });
});
