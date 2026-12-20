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
  homepageBlocks,
  menuItems,
  menus,
  pages,
  sessions,
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
import { hashPassword } from "../../app/lib/auth.server";
import { listRevisions } from "../../app/services/articles.server";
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

async function loginAs(email: string, password: string): Promise<string> {
  const form = new FormData();
  form.set("email", email);
  form.set("password", password);
  const res = await fetchWorker("/admin/login", {
    method: "POST",
    body: form,
  });
  expect(res.status).toBe(302);
  return extractSessionCookie(res);
}

describe("Admin Studio & Articles routes", () => {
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
    await db.delete(sessions);
    await db.delete(users);

    const listed = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));
  });

  it("redirects unauthenticated GET /admin to /admin/setup when no users exist, and /admin/login when users exist", async () => {
    const setupRedirect = await fetchWorker("/admin");
    expect(setupRedirect.status).toBe(302);
    expect(setupRedirect.headers.get("Location")).toBe("/admin/setup");

    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const loginRedirect = await fetchWorker("/admin");
    expect(loginRedirect.status).toBe(302);
    expect(loginRedirect.headers.get("Location")).toBe("/admin/login");
  });

  it("allows authenticated admin to create a draft, publish it, purge KV cache, and view it on /article/:slug", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      email: "chief@example.com",
      name: "Chief Editor",
      slug: "chief-editor",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("chief@example.com", "AdminPass123!");

    // Dashboard renders KPIs
    const dashRes = await fetchWorker("/admin", {
      headers: { Cookie: cookie },
    });
    expect(dashRes.status).toBe(200);
    const dashHtml = await dashRes.text();
    expect(dashHtml).toContain("Editorial Studio");

    const [cat] = await db.select().from(categories).limit(1);
    expect(cat).toBeDefined();

    // Create draft article
    const createForm = new FormData();
    createForm.set("title", "Breaking Edge Dispatch");
    createForm.set("slug", "breaking-edge-dispatch");
    createForm.set("subtitle", "Real-time reporting from the edge");
    createForm.set("excerpt", "A short summary for the front page.");
    createForm.set(
      "contentJson",
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Initial draft body." }],
          },
        ],
      }),
    );
    createForm.set("contentHtml", "<p>Initial draft body.</p>");
    createForm.set("status", "draft");
    createForm.set("primaryCategoryId", String(cat!.id));

    const createRes = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: cookie },
      body: createForm,
    });
    expect(createRes.status).toBe(302);
    const location = createRes.headers.get("Location") ?? "";
    expect(location).toMatch(/^\/admin\/articles\/\d+$/);
    const articleId = Number(location.split("/").pop());

    const [created] = await db
      .select()
      .from(articles)
      .where(eq(articles.id, articleId))
      .limit(1);
    expect(created).toBeDefined();
    expect(created!.status).toBe("draft");

    // Populate KV cache to verify purge on publish
    await env.CACHE_KV.put("cache:home", JSON.stringify({ stale: true }), {
      expirationTtl: 120,
    });

    // Update to published
    const publishForm = new FormData();
    publishForm.set("title", "Breaking Edge Dispatch Published");
    publishForm.set("slug", "breaking-edge-dispatch");
    publishForm.set("subtitle", "Real-time reporting from the edge");
    publishForm.set("excerpt", "A short summary for the front page.");
    publishForm.set(
      "contentJson",
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Published body content." }],
          },
        ],
      }),
    );
    publishForm.set("contentHtml", "<p>Published body content.</p>");
    publishForm.set("status", "published");
    publishForm.set("primaryCategoryId", String(cat!.id));

    const publishRes = await fetchWorker(`/admin/articles/${articleId}`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: publishForm,
    });
    expect(publishRes.status).toBe(302);

    // KV cache should be purged
    const cachedHome = await env.CACHE_KV.get("cache:home");
    expect(cachedHome).toBeNull();

    // Public article route should now render the published article
    const publicRes = await fetchWorker("/article/breaking-edge-dispatch");
    expect(publicRes.status).toBe(200);
    const publicHtml = await publicRes.text();
    expect(publicHtml).toContain("Breaking Edge Dispatch Published");
    expect(publicHtml).toContain("Published body content.");
  });

  it("blocks author role from publishing or scheduling articles (403)", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("AuthorPass123!");
    await db.insert(users).values({
      email: "writer@example.com",
      name: "Staff Writer",
      slug: "staff-writer",
      passwordHash,
      role: "author",
      isActive: true,
    });

    const cookie = await loginAs("writer@example.com", "AuthorPass123!");

    const publishAttempt = new FormData();
    publishAttempt.set("title", "Unauthorized Publish");
    publishAttempt.set(
      "contentJson",
      JSON.stringify({ type: "doc", content: [] }),
    );
    publishAttempt.set("contentHtml", "<p>Body</p>");
    publishAttempt.set("status", "published");

    const res = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: cookie },
      body: publishAttempt,
    });
    expect(res.status).toBe(403);

    // Author CAN save a draft
    const draftForm = new FormData();
    draftForm.set("title", "Author Draft Story");
    draftForm.set("contentJson", JSON.stringify({ type: "doc", content: [] }));
    draftForm.set("contentHtml", "<p>Draft by author</p>");
    draftForm.set("status", "draft");

    const draftRes = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: cookie },
      body: draftForm,
    });
    expect(draftRes.status).toBe(302);
    const articleId = Number(
      (draftRes.headers.get("Location") ?? "").split("/").pop(),
    );

    // Author cannot update existing draft to scheduled either
    const scheduleAttempt = new FormData();
    scheduleAttempt.set("title", "Author Draft Story");
    scheduleAttempt.set(
      "contentJson",
      JSON.stringify({ type: "doc", content: [] }),
    );
    scheduleAttempt.set("contentHtml", "<p>Draft by author</p>");
    scheduleAttempt.set("status", "scheduled");

    const scheduleRes = await fetchWorker(`/admin/articles/${articleId}`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: scheduleAttempt,
    });
    expect(scheduleRes.status).toBe(403);
  });

  it("restores a prior revision when POST /admin/articles/:id is called with intent=restore_revision", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("EditorPass123!");
    await db.insert(users).values({
      email: "editor@example.com",
      name: "Managing Editor",
      slug: "managing-editor",
      passwordHash,
      role: "editor",
      isActive: true,
    });

    const cookie = await loginAs("editor@example.com", "EditorPass123!");

    // Create v1
    const v1Form = new FormData();
    v1Form.set("title", "Original Headline v1");
    v1Form.set(
      "contentJson",
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Version one text." }],
          },
        ],
      }),
    );
    v1Form.set("contentHtml", "<p>Version one text.</p>");
    v1Form.set("status", "draft");

    const createRes = await fetchWorker("/admin/articles/new", {
      method: "POST",
      headers: { Cookie: cookie },
      body: v1Form,
    });
    expect(createRes.status).toBe(302);
    const articleId = Number(
      (createRes.headers.get("Location") ?? "").split("/").pop(),
    );

    // Update to v2 (saves v1 into article_revisions)
    const v2Form = new FormData();
    v2Form.set("title", "Edited Headline v2");
    v2Form.set(
      "contentJson",
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Version two text." }],
          },
        ],
      }),
    );
    v2Form.set("contentHtml", "<p>Version two text.</p>");
    v2Form.set("status", "draft");

    const updateRes = await fetchWorker(`/admin/articles/${articleId}`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: v2Form,
    });
    expect(updateRes.status).toBe(302);

    const revisions = await listRevisions(db, articleId);
    expect(revisions.length).toBeGreaterThanOrEqual(1);
    const v1Revision = revisions.find((r) => r.title === "Original Headline v1");
    expect(v1Revision).toBeDefined();

    // Restore v1
    const restoreForm = new FormData();
    restoreForm.set("intent", "restore_revision");
    restoreForm.set("revisionId", String(v1Revision!.id));

    const restoreRes = await fetchWorker(`/admin/articles/${articleId}`, {
      method: "POST",
      headers: { Cookie: cookie },
      body: restoreForm,
    });
    expect(restoreRes.status).toBe(302);

    const [restored] = await db
      .select()
      .from(articles)
      .where(eq(articles.id, articleId))
      .limit(1);
    expect(restored?.title).toBe("Original Headline v1");
    expect(restored?.contentHtml).toContain("Version one text.");
  });

  it("includes articles matching primaryCategoryId in GET /admin/articles?category=... even when article_categories has rows", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("AdminPass123!");
    const [adminUser] = await db
      .insert(users)
      .values({
        email: "filter-admin@example.com",
        name: "Filter Admin",
        slug: "filter-admin",
        passwordHash,
        role: "admin",
        isActive: true,
      })
      .returning();

    const [cat] = await db.select().from(categories).limit(1);
    expect(cat).toBeDefined();

    // Insert an article with primaryCategoryId set but no article_categories row,
    // while seeded articles already have article_categories rows for this category.
    await db.insert(articles).values({
      title: "Primary Category Only Story",
      slug: "primary-category-only-story",
      contentJson: JSON.stringify({ type: "doc", content: [] }),
      contentHtml: "<p>Body</p>",
      status: "draft",
      authorId: adminUser!.id,
      primaryCategoryId: cat!.id,
    });

    const cookie = await loginAs("filter-admin@example.com", "AdminPass123!");
    const res = await fetchWorker(
      `/admin/articles?category=${encodeURIComponent(cat!.slug)}`,
      { headers: { Cookie: cookie } },
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Primary Category Only Story");
  });

  it("blocks author from reading another user's draft via GET /admin/articles/:id (403) and deletes cleanly without hidden save intent", async () => {
    const db = getDb(env.DB);
    const [admin] = await db
      .insert(users)
      .values({
        email: "owner@example.com",
        name: "Owner",
        slug: "owner",
        passwordHash: await hashPassword("OwnerPass123!"),
        role: "admin",
        isActive: true,
      })
      .returning();
    await db.insert(users).values({
      email: "other-author@example.com",
      name: "Other Author",
      slug: "other-author",
      passwordHash: await hashPassword("OtherPass123!"),
      role: "author",
      isActive: true,
    });

    const [article] = await db
      .insert(articles)
      .values({
        title: "Private Draft",
        slug: "private-draft",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: '<p>Draft</p><video controls src="/media/clip.mp4"></video>',
        status: "draft",
        authorId: admin!.id,
      })
      .returning();

    const authorCookie = await loginAs("other-author@example.com", "OtherPass123!");
    const forbiddenRes = await fetchWorker(`/admin/articles/${article!.id}`, {
      headers: { Cookie: authorCookie },
    });
    expect(forbiddenRes.status).toBe(403);

    const adminCookie = await loginAs("owner@example.com", "OwnerPass123!");
    const editorRes = await fetchWorker(`/admin/articles/${article!.id}`, {
      headers: { Cookie: adminCookie },
    });
    expect(editorRes.status).toBe(200);
    const editorHtml = await editorRes.text();
    expect(editorHtml).not.toMatch(/type="hidden"\s+name="intent"\s+value="save"/);

    const deleteForm = new FormData();
    deleteForm.set("intent", "delete");
    const delRes = await fetchWorker(`/admin/articles/${article!.id}`, {
      method: "POST",
      headers: { Cookie: adminCookie },
      body: deleteForm,
    });
    expect(delRes.status).toBe(302);
    expect(
      await db.select().from(articles).where(eq(articles.id, article!.id)),
    ).toHaveLength(0);
  });
});
