import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../../app/db/client";
import {
  categories,
  contactSubmissions,
  homepageBlocks,
  media,
  menuItems,
  menus,
  newsletterSubscribers,
  pages,
  sessions,
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
import { hashPassword } from "../../app/lib/auth.server";
import { CACHE_KEYS } from "../../app/lib/cache.server";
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

describe("Admin Studio Modules (Pages, Media, Taxonomy, Menus, Appearance, Inbox, Users, Settings)", () => {
  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });

  beforeEach(async () => {
    const db = getDb(env.DB);
    await db.delete(contactSubmissions);
    await db.delete(newsletterSubscribers);
    await db.delete(pages);
    await db.delete(menuItems);
    await db.delete(menus);
    await db.delete(homepageBlocks);
    await db.delete(media);
    await db.delete(siteSettings);
    await db.delete(categories);
    await db.delete(tags);
    await db.delete(sessions);
    await db.delete(users);

    const listed = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));
  });

  it("allows admin to update site_settings and homepage_blocks via /admin/appearance and purges KV cache", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("admin@example.com", "AdminPass123!");

    await env.CACHE_KV.put(CACHE_KEYS.home(), JSON.stringify({ stale: true }), {
      expirationTtl: 120,
    });
    expect(await env.CACHE_KV.get(CACHE_KEYS.home())).not.toBeNull();

    const blocksPayload = [
      {
        type: "breaking_bar",
        title: "Urgent Ticker",
        configJson: JSON.stringify({ limit: 5 }),
        sortOrder: 0,
        isEnabled: true,
      },
      {
        type: "hero_spotlight",
        title: "Top Stories",
        configJson: JSON.stringify({ limit: 3 }),
        sortOrder: 1,
        isEnabled: true,
      },
    ];

    const form = new FormData();
    form.set("intent", "save_appearance");
    form.set("preset", "viral-trend");
    form.set("primaryColor", "#1d4ed8");
    form.set("accentColor", "#f59e0b");
    form.set("locale", "ar");
    form.set("direction", "rtl");
    form.set("adsenseClientId", "ca-pub-1234567890");
    form.set("blocksJson", JSON.stringify(blocksPayload));

    const res = await fetchWorker("/admin/appearance", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(res.status).toBe(200);

    // KV cache should be purged
    expect(await env.CACHE_KV.get(CACHE_KEYS.home())).toBeNull();

    // Verify D1 site_settings & homepage_blocks updated
    const [themeSetting] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "theme"))
      .limit(1);
    expect(themeSetting).toBeDefined();
    const parsedTheme = JSON.parse(themeSetting!.valueJson) as {
      preset: string;
      primaryColor: string;
    };
    expect(parsedTheme.preset).toBe("viral-trend");
    expect(parsedTheme.primaryColor).toBe("#1d4ed8");

    const [siteInfoSetting] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "site_info"))
      .limit(1);
    const parsedInfo = JSON.parse(siteInfoSetting!.valueJson) as {
      locale: string;
      direction: string;
    };
    expect(parsedInfo.locale).toBe("ar");
    expect(parsedInfo.direction).toBe("rtl");

    const savedBlocks = await db.select().from(homepageBlocks);
    expect(savedBlocks).toHaveLength(2);
    expect(savedBlocks[0]!.type).toBe("breaking_bar");
    expect(savedBlocks[1]!.title).toBe("Top Stories");
  });

  it("allows admin to export /admin/inbox?export=contact and ?export=newsletter as text/csv with formula neutralization", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    await db.insert(contactSubmissions).values({
      name: "=CMD|'/C calc'!A0",
      email: "reader@example.com",
      subject: "Tip",
      message: "Hello, \"world\"",
      status: "unread",
    });

    await db.insert(newsletterSubscribers).values({
      email: "subscriber@example.com",
      status: "active",
    });

    const cookie = await loginAs("admin@example.com", "AdminPass123!");

    const contactRes = await fetchWorker("/admin/inbox?export=contact", {
      headers: { Cookie: cookie },
    });
    expect(contactRes.status).toBe(200);
    expect(contactRes.headers.get("Content-Type")).toContain("text/csv");
    expect(contactRes.headers.get("Content-Disposition")).toContain(
      "attachment",
    );
    const contactCsv = await contactRes.text();
    expect(contactCsv).toContain("reader@example.com");
    // Formula injection neutralized
    expect(contactCsv).toContain("'=CMD|'/C calc'!A0");

    const newsletterRes = await fetchWorker("/admin/inbox?export=newsletter", {
      headers: { Cookie: cookie },
    });
    expect(newsletterRes.status).toBe(200);
    expect(newsletterRes.headers.get("Content-Type")).toContain("text/csv");
    expect(newsletterRes.headers.get("Content-Disposition")).toContain(
      "attachment",
    );
    const newsletterCsv = await newsletterRes.text();
    expect(newsletterCsv).toContain("subscriber@example.com");
  });

  it("allows admin to create a new user on /admin/users, while editor receives 403 on /admin/users and /admin/settings", async () => {
    const db = getDb(env.DB);
    const adminHash = await hashPassword("AdminPass123!");
    const editorHash = await hashPassword("EditorPass123!");

    await db.insert(users).values([
      {
        email: "admin@example.com",
        name: "Admin User",
        slug: "admin-user",
        passwordHash: adminHash,
        role: "admin",
        isActive: true,
      },
      {
        email: "editor@example.com",
        name: "Editor User",
        slug: "editor-user",
        passwordHash: editorHash,
        role: "editor",
        isActive: true,
      },
    ]);

    const editorCookie = await loginAs("editor@example.com", "EditorPass123!");

    const editorUsersGet = await fetchWorker("/admin/users", {
      headers: { Cookie: editorCookie },
    });
    expect(editorUsersGet.status).toBe(403);

    const editorSettingsGet = await fetchWorker("/admin/settings", {
      headers: { Cookie: editorCookie },
    });
    expect(editorSettingsGet.status).toBe(403);

    const adminCookie = await loginAs("admin@example.com", "AdminPass123!");
    const createForm = new FormData();
    createForm.set("intent", "create");
    createForm.set("name", "New Author");
    createForm.set("email", "newauthor@example.com");
    createForm.set("password", "AuthorPass123!");
    createForm.set("role", "author");

    const createRes = await fetchWorker("/admin/users", {
      method: "POST",
      headers: { Cookie: adminCookie },
      body: createForm,
    });
    expect(createRes.status).toBe(200);

    const [createdUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, "newauthor@example.com"))
      .limit(1);
    expect(createdUser).toBeDefined();
    expect(createdUser!.role).toBe("author");
    expect(createdUser!.isActive).toBe(true);
  });

  it("allows admin to create and publish a static page via /admin/pages/new and view it on /page/:slug", async () => {
    const db = getDb(env.DB);
    await seedDemoData(db, env.DB);

    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("admin@example.com", "AdminPass123!");

    const form = new FormData();
    form.set("intent", "save");
    form.set("title", "Editorial Standards");
    form.set("slug", "editorial-standards");
    form.set("template", "default");
    form.set("status", "published");
    form.set("contentJson", JSON.stringify({ type: "doc", content: [] }));
    form.set(
      "contentHtml",
      "<p>Our newsroom adheres to strict verification standards.</p>",
    );
    form.set("seoTitle", "Editorial Standards");
    form.set("seoDescription", "How we verify and publish journalism.");

    const createRes = await fetchWorker("/admin/pages/new", {
      method: "POST",
      headers: { Cookie: cookie },
      body: form,
    });
    expect(createRes.status).toBe(302);
    const location = createRes.headers.get("Location") ?? "";
    expect(location).toMatch(/^\/admin\/pages\/\d+/);

    const publicRes = await fetchWorker("/page/editorial-standards");
    expect(publicRes.status).toBe(200);
    const html = await publicRes.text();
    expect(html).toContain("Editorial Standards");
    expect(html).toContain("strict verification standards");
  });

  it("preserves category description when omitted on update and allows unchecking adsEnabled via adsEnabledPresent", async () => {
    const db = getDb(env.DB);
    const passwordHash = await hashPassword("AdminPass123!");
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash,
      role: "admin",
      isActive: true,
    });

    const [cat] = await db
      .insert(categories)
      .values({
        name: "Science",
        slug: "science",
        description: "In-depth science reporting",
        sortOrder: 0,
        showInNav: true,
      })
      .returning();

    await db.insert(siteSettings).values({
      key: "monetization",
      valueJson: JSON.stringify({
        adsenseClientId: "ca-pub-999",
        headerSlotId: "",
        sidebarSlotId: "",
        inArticleSlotId: "",
        enabled: true,
      }),
    });

    const cookie = await loginAs("admin@example.com", "AdminPass123!");

    // Update category without description field -> description must be preserved
    const catForm = new FormData();
    catForm.set("intent", "update");
    catForm.set("id", String(cat!.id));
    catForm.set("name", "Science & Space");
    catForm.set("slug", "science");
    catForm.set("sortOrder", "1");
    catForm.set("showInNav", "on");

    const catRes = await fetchWorker("/admin/categories", {
      method: "POST",
      headers: { Cookie: cookie },
      body: catForm,
    });
    expect(catRes.status).toBe(200);

    const [updatedCat] = await db
      .select()
      .from(categories)
      .where(eq(categories.id, cat!.id))
      .limit(1);
    expect(updatedCat!.name).toBe("Science & Space");
    expect(updatedCat!.description).toBe("In-depth science reporting");

    // Uncheck adsEnabled in UI form (adsEnabledPresent=1, adsEnabled omitted)
    const appForm = new FormData();
    appForm.set("intent", "save_appearance");
    appForm.set("adsEnabledPresent", "1");
    appForm.set("preset", "editorial-magazine");
    appForm.set("adsenseClientId", "ca-pub-999");

    const appRes = await fetchWorker("/admin/appearance", {
      method: "POST",
      headers: { Cookie: cookie },
      body: appForm,
    });
    expect(appRes.status).toBe(200);

    const [monSetting] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "monetization"))
      .limit(1);
    const parsedMon = JSON.parse(monSetting!.valueJson) as { enabled: boolean };
    expect(parsedMon.enabled).toBe(false);
  });

  it("renders valid sidebar links with no broken /admin/taxonomy, /admin/homepage, or /admin/redirects URLs", async () => {
    const db = getDb(env.DB);
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "admin",
      isActive: true,
    });

    const cookie = await loginAs("admin@example.com", "AdminPass123!");
    const res = await fetchWorker("/admin", { headers: { Cookie: cookie } });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('href="/admin/categories"');
    expect(html).toContain('href="/admin/tags"');
    expect(html).toContain('href="/admin/appearance"');
    expect(html).not.toContain('href="/admin/taxonomy"');
    expect(html).not.toContain('href="/admin/homepage"');
    expect(html).not.toContain('href="/admin/redirects"');
  });

  it("validates menu URLs (rejects javascript:/data: with 400) and supports deleting pages, categories, and tags", async () => {
    const db = getDb(env.DB);
    await db.insert(users).values({
      email: "admin@example.com",
      name: "Admin User",
      slug: "admin-user",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "admin",
      isActive: true,
    });
    const cookie = await loginAs("admin@example.com", "AdminPass123!");

    // Reject javascript: and data: menu items
    for (const badUrl of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) {
      const badMenu = new FormData();
      badMenu.set("location", "header");
      badMenu.set(
        "itemsJson",
        JSON.stringify([{ label: "Evil", urlOrRef: badUrl, target: "_self", sortOrder: 0 }]),
      );
      const badRes = await fetchWorker("/admin/menus", {
        method: "POST",
        headers: { Cookie: cookie },
        body: badMenu,
      });
      expect(badRes.status).toBe(400);
    }

    // Allow safe menu items
    const goodMenu = new FormData();
    goodMenu.set("location", "header");
    goodMenu.set(
      "itemsJson",
      JSON.stringify([
        { label: "Home", urlOrRef: "/", target: "_self", sortOrder: 0 },
        { label: "Docs", urlOrRef: "https://example.com", target: "_blank", sortOrder: 1 },
        { label: "Jump", urlOrRef: "#top", target: "_self", sortOrder: 2 },
      ]),
    );
    const goodRes = await fetchWorker("/admin/menus", {
      method: "POST",
      headers: { Cookie: cookie },
      body: goodMenu,
    });
    expect(goodRes.status).toBe(200);

    // Seed category, tag, and page to verify form HTML has no conflicting hidden intent and delete works
    const [cat] = await db
      .insert(categories)
      .values({ name: "Temp Cat", slug: "temp-cat", sortOrder: 0, showInNav: true })
      .returning();
    const [tag] = await db
      .insert(tags)
      .values({ name: "Temp Tag", slug: "temp-tag" })
      .returning();
    const [page] = await db
      .insert(pages)
      .values({
        title: "Temp Page",
        slug: "temp-page",
        template: "default",
        status: "draft",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: "<p>temp</p>",
      })
      .returning();

    const pageHtml = await (
      await fetchWorker(`/admin/pages/${page!.id}`, { headers: { Cookie: cookie } })
    ).text();
    expect(pageHtml).not.toContain('name="intent" value="save" type="hidden"');
    expect(pageHtml).not.toMatch(/type="hidden"\s+name="intent"\s+value="save"/);

    const catHtml = await (
      await fetchWorker("/admin/categories", { headers: { Cookie: cookie } })
    ).text();
    expect(catHtml).not.toMatch(/type="hidden"\s+name="intent"\s+value="update"/);

    const tagHtml = await (
      await fetchWorker("/admin/tags", { headers: { Cookie: cookie } })
    ).text();
    expect(tagHtml).not.toMatch(/type="hidden"\s+name="intent"\s+value="update"/);

    // Verify deletes succeed
    const delCat = new FormData();
    delCat.set("intent", "delete");
    delCat.set("id", String(cat!.id));
    expect(
      (await fetchWorker("/admin/categories", { method: "POST", headers: { Cookie: cookie }, body: delCat })).status,
    ).toBe(200);
    expect(await db.select().from(categories).where(eq(categories.id, cat!.id))).toHaveLength(0);

    const delTag = new FormData();
    delTag.set("intent", "delete");
    delTag.set("id", String(tag!.id));
    expect(
      (await fetchWorker("/admin/tags", { method: "POST", headers: { Cookie: cookie }, body: delTag })).status,
    ).toBe(200);
    expect(await db.select().from(tags).where(eq(tags.id, tag!.id))).toHaveLength(0);

    const delPage = new FormData();
    delPage.set("intent", "delete");
    expect(
      (await fetchWorker(`/admin/pages/${page!.id}`, { method: "POST", headers: { Cookie: cookie }, body: delPage })).status,
    ).toBe(302);
    expect(await db.select().from(pages).where(eq(pages.id, page!.id))).toHaveLength(0);
  });

  it("enforces RBAC on /admin/media (author ownership) and blocks admin self-demotion on /admin/users", async () => {
    const db = getDb(env.DB);
    const [admin] = await db
      .insert(users)
      .values({
        email: "admin@example.com",
        name: "Admin",
        slug: "admin",
        passwordHash: await hashPassword("AdminPass123!"),
        role: "admin",
        isActive: true,
      })
      .returning();
    const [author1] = await db
      .insert(users)
      .values({
        email: "author1@example.com",
        name: "Author One",
        slug: "author-one",
        passwordHash: await hashPassword("AuthorPass123!"),
        role: "author",
        isActive: true,
      })
      .returning();

    const [adminMedia] = await db
      .insert(media)
      .values({
        r2Key: "admin-photo.webp",
        url: "/media/admin-photo.webp",
        filename: "admin-photo.webp",
        mimeType: "image/webp",
        sizeBytes: 100,
        uploadedBy: admin!.id,
      })
      .returning();
    const [authorMedia] = await db
      .insert(media)
      .values({
        r2Key: "author-photo.webp",
        url: "/media/author-photo.webp",
        filename: "author-photo.webp",
        mimeType: "image/webp",
        sizeBytes: 100,
        uploadedBy: author1!.id,
      })
      .returning();

    const adminCookie = await loginAs("admin@example.com", "AdminPass123!");
    const authorCookie = await loginAs("author1@example.com", "AuthorPass123!");

    // Author cannot update or delete admin's media
    const updOther = new FormData();
    updOther.set("intent", "update");
    updOther.set("id", String(adminMedia!.id));
    updOther.set("altText", "Hacked");
    expect(
      (await fetchWorker("/admin/media", { method: "POST", headers: { Cookie: authorCookie }, body: updOther })).status,
    ).toBe(403);

    const delOther = new FormData();
    delOther.set("intent", "delete");
    delOther.set("id", String(adminMedia!.id));
    expect(
      (await fetchWorker("/admin/media", { method: "POST", headers: { Cookie: authorCookie }, body: delOther })).status,
    ).toBe(403);

    // Author CAN update their own media
    const updOwn = new FormData();
    updOwn.set("intent", "update");
    updOwn.set("id", String(authorMedia!.id));
    updOwn.set("altText", "My photo");
    expect(
      (await fetchWorker("/admin/media", { method: "POST", headers: { Cookie: authorCookie }, body: updOwn })).status,
    ).toBe(200);

    // Admin cannot demote themselves
    const selfDemote = new FormData();
    selfDemote.set("intent", "update_role");
    selfDemote.set("id", String(admin!.id));
    selfDemote.set("role", "author");
    expect(
      (await fetchWorker("/admin/users", { method: "POST", headers: { Cookie: adminCookie }, body: selfDemote })).status,
    ).toBe(400);

    const [stillAdmin] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, admin!.id));
    expect(stillAdmin?.role).toBe("admin");
  });
});
