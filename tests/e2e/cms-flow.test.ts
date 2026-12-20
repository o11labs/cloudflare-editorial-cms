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
  articleRevisions,
  articles,
  articleTags,
  categories,
  contactSubmissions,
  homepageBlocks,
  media,
  menuItems,
  menus,
  newsletterSubscribers,
  pages,
  redirects,
  sessions,
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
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

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("Set-Cookie") ?? "";
  const match = setCookie.match(/cms_session=[^;]+/);
  if (!match) {
    throw new Error(`Expected cms_session cookie in Set-Cookie: ${setCookie}`);
  }
  return match[0];
}

async function clearKvNamespace(kv: KVNamespace): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await kv.list({ cursor });
    await Promise.all(listed.keys.map((k) => kv.delete(k.name)));
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

describe("End-to-end CMS lifecycle", () => {
  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });

  beforeEach(async () => {
    const db = getDb(env.DB);
    await env.DB.prepare("DELETE FROM articles_fts").run();
    await db.delete(articleRevisions);
    await db.delete(articleTags);
    await db.delete(articleCategories);
    await db.delete(articles);
    await db.delete(categories);
    await db.delete(tags);
    await db.delete(pages);
    await db.delete(menuItems);
    await db.delete(menus);
    await db.delete(homepageBlocks);
    await db.delete(siteSettings);
    await db.delete(contactSubmissions);
    await db.delete(newsletterSubscribers);
    await db.delete(redirects);
    await db.delete(media);
    await db.delete(sessions);
    await db.delete(users);
    await clearKvNamespace(env.CACHE_KV);
  });

  it("completes setup -> seed -> publish -> search -> appearance RTL -> inbox CSV -> cron", async () => {
    const db = getDb(env.DB);

    // 1. Initial GET /admin redirects to /admin/setup; POST /admin/setup creates admin + session
    const initialAdminRes = await fetchWorker("/admin");
    expect(initialAdminRes.status).toBe(302);
    expect(initialAdminRes.headers.get("Location")).toBe("/admin/setup");

    const setupForm = new FormData();
    setupForm.set("name", "Editor in Chief");
    setupForm.set("email", "chief@newsroom.test");
    setupForm.set("password", "StrongPass123!");
    setupForm.set("confirmPassword", "StrongPass123!");

    const setupRes = await fetchWorker("/admin/setup", {
      method: "POST",
      body: setupForm,
    });
    expect(setupRes.status).toBe(302);
    expect(setupRes.headers.get("Location")).toBe("/admin");
    const sessionCookie = extractSessionCookie(setupRes);

    // 2. seedDemoData populates demo content; GET / renders the magazine homepage
    await seedDemoData(db, env.DB);

    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain("Edge-First Newsrooms");

    // 3. Create and publish a new article via /admin/articles/new -> visible on /article/:slug & /search
    const [primaryCat] = await db.select().from(categories).limit(1);
    expect(primaryCat).toBeDefined();

    const publishForm = new FormData();
    publishForm.set("title", "Quantum Edge Dispatch");
    publishForm.set("slug", "quantum-edge-dispatch");
    publishForm.set("subtitle", "Live verification from Cloudflare Workers");
    publishForm.set("excerpt", "An end-to-end published editorial story.");
    publishForm.set(
      "contentJson",
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Quantum Edge Dispatch body content indexed in FTS5.",
              },
            ],
          },
        ],
      }),
    );
    publishForm.set(
      "contentHtml",
      "<p>Quantum Edge Dispatch body content indexed in FTS5.</p>",
    );
    publishForm.set("status", "published");
    publishForm.set("primaryCategoryId", String(primaryCat!.id));
    publishForm.append("categoryIds", String(primaryCat!.id));
    publishForm.set("isFeatured", "on");

    const createRes = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: sessionCookie },
      body: publishForm,
    });
    expect(createRes.status).toBe(302);

    const articleRes = await fetchWorker("/article/quantum-edge-dispatch");
    expect(articleRes.status).toBe(200);
    const articleHtml = await articleRes.text();
    expect(articleHtml).toContain("Quantum Edge Dispatch");
    expect(articleHtml).toContain(
      "Quantum Edge Dispatch body content indexed in FTS5.",
    );

    const searchRes = await fetchWorker("/search?q=Quantum");
    expect(searchRes.status).toBe(200);
    const searchHtml = await searchRes.text();
    expect(searchHtml).toContain("Quantum Edge Dispatch");

    // 4. Switch theme preset (viral-trend) and locale: "ar", direction: "rtl" via /admin/appearance
    const appearanceForm = new FormData();
    appearanceForm.set("intent", "save_appearance");
    appearanceForm.set("preset", "viral-trend");
    appearanceForm.set("primaryColor", "#dc2626");
    appearanceForm.set("accentColor", "#f59e0b");
    appearanceForm.set("locale", "ar");
    appearanceForm.set("direction", "rtl");
    appearanceForm.set("blocksJson", JSON.stringify([]));

    const appearanceRes = await fetchWorker("/admin/appearance", {
      method: "POST",
      headers: { Cookie: sessionCookie },
      body: appearanceForm,
    });
    expect(appearanceRes.status).toBe(200);

    const rtlHomeRes = await fetchWorker("/");
    expect(rtlHomeRes.status).toBe(200);
    const rtlHomeHtml = await rtlHomeRes.text();
    expect(rtlHomeHtml).toContain('lang="ar"');
    expect(rtlHomeHtml).toContain('dir="rtl"');
    expect(rtlHomeHtml).toContain('data-theme-preset="viral-trend"');

    // 5. Public contact/newsletter submissions appear in /admin/inbox and export as text/csv
    const contactRes = await fetchWorker("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Layla Reader",
        email: "layla@reader.test",
        subject: "Story Tip",
        message: "Great coverage on edge computing.",
      }),
    });
    expect(contactRes.status).toBe(201);

    const newsletterRes = await fetchWorker("/api/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "subscriber@reader.test" }),
    });
    expect(newsletterRes.status).toBe(201);

    const inboxRes = await fetchWorker("/admin/inbox", {
      headers: { Cookie: sessionCookie },
    });
    expect(inboxRes.status).toBe(200);
    const inboxHtml = await inboxRes.text();
    expect(inboxHtml).toContain("layla@reader.test");
    expect(inboxHtml).toContain("subscriber@reader.test");

    const exportContactRes = await fetchWorker("/admin/inbox?export=contact", {
      headers: { Cookie: sessionCookie },
    });
    expect(exportContactRes.status).toBe(200);
    expect(exportContactRes.headers.get("Content-Type")).toContain("text/csv");
    expect(await exportContactRes.text()).toContain("layla@reader.test");

    const exportNewsletterRes = await fetchWorker(
      "/admin/inbox?export=newsletter",
      { headers: { Cookie: sessionCookie } },
    );
    expect(exportNewsletterRes.status).toBe(200);
    expect(exportNewsletterRes.headers.get("Content-Type")).toContain(
      "text/csv",
    );
    expect(await exportNewsletterRes.text()).toContain(
      "subscriber@reader.test",
    );

    // 6. View beacon + scheduled Cron publishes due scheduled articles & flushes view counts
    const [publishedRow] = await db
      .select({ id: articles.id, viewCount: articles.viewCount })
      .from(articles)
      .where(eq(articles.slug, "quantum-edge-dispatch"))
      .limit(1);
    expect(publishedRow).toBeDefined();

    const viewRes = await fetchWorker(`/api/articles/${publishedRow!.id}/view`, {
      method: "POST",
    });
    expect(viewRes.status).toBe(200);

    const pastScheduledAt = new Date(Date.now() - 60_000).toISOString();
    const scheduledForm = new FormData();
    scheduledForm.set("title", "Scheduled Morning Briefing");
    scheduledForm.set("slug", "scheduled-morning-briefing");
    scheduledForm.set("contentJson", JSON.stringify({ type: "doc", content: [] }));
    scheduledForm.set("contentHtml", "<p>Scheduled briefing body.</p>");
    scheduledForm.set("status", "scheduled");
    scheduledForm.set("scheduledAt", pastScheduledAt);
    scheduledForm.set("primaryCategoryId", String(primaryCat!.id));

    const createScheduledRes = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: sessionCookie },
      body: scheduledForm,
    });
    expect(createScheduledRes.status).toBe(302);

    const cronCtx = createExecutionContext();
    await worker.scheduled(
      {
        scheduledTime: Date.now(),
        cron: "*/5 * * * *",
        noRetry() {},
      } as ScheduledController,
      env as unknown as Env,
      cronCtx,
    );
    await waitOnExecutionContext(cronCtx);

    const [updatedPublished] = await db
      .select({ viewCount: articles.viewCount })
      .from(articles)
      .where(eq(articles.id, publishedRow!.id))
      .limit(1);
    expect(updatedPublished!.viewCount).toBe(publishedRow!.viewCount + 1);

    const scheduledLiveRes = await fetchWorker(
      "/article/scheduled-morning-briefing",
    );
    expect(scheduledLiveRes.status).toBe(200);
    expect(await scheduledLiveRes.text()).toContain(
      "Scheduled Morning Briefing",
    );
  });
});
