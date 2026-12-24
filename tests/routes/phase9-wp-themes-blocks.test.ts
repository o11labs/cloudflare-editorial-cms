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

describe("Phase 9: /admin/themes, Custom Blocks & Quick Edit", () => {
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

  it("renders /admin/themes and activates minimal-journal theme layout", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "WP Theme Admin",
      email: "wp-theme@example.com",
      slug: "wp-theme-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("wp-theme@example.com", "AdminPass123!");

    const themesRes = await fetchWorker("/admin/themes", {
      headers: { Cookie: cookie },
    });
    expect(themesRes.status).toBe(200);
    const themesHtml = await themesRes.text();
    expect(themesHtml).toContain("Modern Digital Magazine");
    expect(themesHtml).toContain("Noir Press");
    expect(themesHtml).toContain("Minimal Journal");

    const activateForm = new FormData();
    activateForm.set("themeId", "minimal-journal");
    const activateRes = await fetchWorker("/admin/themes", {
      method: "POST",
      headers: { Cookie: cookie },
      body: activateForm,
    });
    expect(activateRes.status).toBe(200);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain('data-theme-preset="minimal-journal"');
    expect(homeHtml).toContain("max-w-5xl");
  });

  it("renders all 4 new custom homepage blocks (quote_callout, author_spotlight, topic_hubs, cta_banner)", async () => {
    const db = getDb(env.DB);
    await db.insert(homepageBlocks).values([
      {
        type: "quote_callout",
        title: "Manifesto",
        configJson: JSON.stringify({
          quote: "Clarity and speed at the global edge.",
          author: "Editorial Board",
          tone: "dark",
        }),
        sortOrder: 90,
        isEnabled: true,
      },
      {
        type: "author_spotlight",
        title: "Meet the Newsroom",
        configJson: "{}",
        sortOrder: 91,
        isEnabled: true,
      },
      {
        type: "topic_hubs",
        title: "Explore Sections",
        configJson: "{}",
        sortOrder: 92,
        isEnabled: true,
      },
      {
        type: "cta_banner",
        title: "Join Us",
        configJson: JSON.stringify({
          badge: "Membership",
          headline: "Support Independent Reporting",
          buttonLabel: "Join Today",
          buttonUrl: "/page/about",
        }),
        sortOrder: 93,
        isEnabled: true,
      },
    ]);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain("Clarity and speed at the global edge.");
    expect(html).toContain("Meet the Newsroom");
    expect(html).toContain("Explore Sections");
    expect(html).toContain("Support Independent Reporting");
  });

  it("supports inline quick_edit in /admin/articles", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      name: "Quick Admin",
      email: "quick-admin@example.com",
      slug: "quick-admin",
      passwordHash,
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("quick-admin@example.com", "AdminPass123!");

    const [article] = await db
      .select()
      .from(articles)
      .where(eq(articles.status, "published"))
      .limit(1);

    const fd = new FormData();
    fd.set("intent", "quick_edit");
    fd.set("id", String(article!.id));
    fd.set("title", "Quick Edited Dispatch Headline");
    fd.set("status", "published");

    const res = await fetchWorker("/admin/articles", {
      method: "POST",
      headers: { Cookie: cookie },
      body: fd,
    });
    expect(res.status).toBe(200);

    const [updated] = await db
      .select({ title: articles.title })
      .from(articles)
      .where(eq(articles.id, article!.id))
      .limit(1);
    expect(updated?.title).toBe("Quick Edited Dispatch Headline");
  });

  it("renders new WP news/magazine layout blocks (editors_picks_mosaic, magazine_feature_split, compact_news_list, opinion_columns)", async () => {
    const db = getDb(env.DB);
    await db.insert(homepageBlocks).values([
      {
        type: "editors_picks_mosaic",
        title: "Editorial Mosaic Picks",
        configJson: JSON.stringify({ limit: 6 }),
        sortOrder: 94,
        isEnabled: true,
      },
      {
        type: "magazine_feature_split",
        title: "Feature Split Focus",
        configJson: JSON.stringify({ categorySlug: "technology", limit: 5 }),
        sortOrder: 95,
        isEnabled: true,
      },
      {
        type: "compact_news_list",
        title: "Global News Wire",
        configJson: JSON.stringify({ limit: 6 }),
        sortOrder: 96,
        isEnabled: true,
      },
      {
        type: "opinion_columns",
        title: "Opinion & Columns",
        configJson: JSON.stringify({ limit: 3 }),
        sortOrder: 97,
        isEnabled: true,
      },
    ]);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain("Editorial Mosaic Picks");
    expect(html).toContain("Staff Briefing");
    expect(html).toContain("Feature Split Focus");
    expect(html).toContain("Global News Wire");
    expect(html).toContain("Opinion &amp; Columns");
    expect(html).toContain("Read Column");
  });
});
