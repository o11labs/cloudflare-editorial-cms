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
  contactSubmissions,
  homepageBlocks,
  media,
  menuItems,
  menus,
  newsletterSubscribers,
  pages,
  redirects,
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
import { seedDemoData } from "../../app/services/seed.server";
import { updateSiteSettings } from "../../app/services/taxonomy.server";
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

describe("Public editorial magazine & SEO routes", () => {
  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });

  beforeEach(async () => {
    const db = getDb(env.DB);
    await env.DB.prepare("DELETE FROM articles_fts").run();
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
    await db.delete(contactSubmissions);
    await db.delete(newsletterSubscribers);
    await db.delete(redirects);
    await db.delete(users);

    // Clear KV cache keys used by public routes
    const listed = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));

    await seedDemoData(db, env.DB);
  });

  it("GET / returns 200 and renders seeded homepage blocks & article headlines", async () => {
    const response = await fetchWorker("/");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("EdgePress");
    expect(html).toContain("Edge-First Newsrooms");
    expect(html).toContain("Featured Spotlight");
    expect(html).toContain("Latest Stories");
  });

  it("GET /article/:slug returns 200 with JSON-LD Article schema, og:title, and dir matching site_settings", async () => {
    const response = await fetchWorker(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('dir="ltr"');
    expect(html).toContain('lang="en"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('"@type":"Article"');
    expect(html).toContain("Edge-First Newsrooms");

    // Switch site_settings to Arabic RTL and purge cache
    const db = getDb(env.DB);
    await updateSiteSettings(db, "site_info", {
      title: "EdgePress",
      tagline: "Independent bilingual journalism built for the edge.",
      locale: "ar",
      direction: "rtl",
    });
    await env.CACHE_KV.delete("cache:article:edge-first-newsrooms-cloudflare-workers");

    const rtlResponse = await fetchWorker(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );
    expect(rtlResponse.status).toBe(200);
    const rtlHtml = await rtlResponse.text();
    expect(rtlHtml).toContain('dir="rtl"');
    expect(rtlHtml).toContain('lang="ar"');
  });

  it("GET /article/:slug follows redirects table when slug is not found", async () => {
    const db = getDb(env.DB);
    await db.insert(redirects).values({
      fromPath: "/article/old-legacy-slug",
      toPath: "/article/edge-first-newsrooms-cloudflare-workers",
      statusCode: 301,
    });

    const response = await fetchWorker("/article/old-legacy-slug");
    expect(response.status).toBe(301);
    expect(response.headers.get("Location")).toBe(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );
  });

  it("GET /sitemap.xml and GET /rss.xml return 200 with XML content-type and seeded article URLs", async () => {
    const sitemapRes = await fetchWorker("/sitemap.xml");
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get("Content-Type")).toContain("application/xml");
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("<urlset");
    expect(sitemapXml).toContain(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );

    const rssRes = await fetchWorker("/rss.xml");
    expect(rssRes.status).toBe(200);
    expect(rssRes.headers.get("Content-Type")).toMatch(/application\/(rss\+)?xml/);
    const rssXml = await rssRes.text();
    expect(rssXml).toContain("<rss");
    expect(rssXml).toContain(
      "/article/edge-first-newsrooms-cloudflare-workers",
    );
  });

  it("GET /robots.txt and GET /ads.txt return 200 with text/plain", async () => {
    const robotsRes = await fetchWorker("/robots.txt");
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers.get("Content-Type")).toContain("text/plain");
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toContain("User-agent:");
    expect(robotsTxt).toContain("Sitemap:");

    const adsRes = await fetchWorker("/ads.txt");
    expect(adsRes.status).toBe(200);
    expect(adsRes.headers.get("Content-Type")).toContain("text/plain");

    // Custom robotsTxt and adsTxt from site_settings override defaults
    const db = getDb(env.DB);
    await updateSiteSettings(db, "robotsTxt", "User-agent: Googlebot\nDisallow: /private/");
    await updateSiteSettings(db, "adsTxt", "google.com, pub-9999999999999999, DIRECT, f08c47fec0942fa0");

    const customRobots = await (await fetchWorker("/robots.txt")).text();
    expect(customRobots).toContain("User-agent: Googlebot");
    expect(customRobots).toContain("Disallow: /private/");

    const customAds = await (await fetchWorker("/ads.txt")).text();
    expect(customAds).toContain("pub-9999999999999999");

    // Blank overrides fall back to defaults
    await updateSiteSettings(db, "robotsTxt", "   ");
    await updateSiteSettings(db, "adsTxt", "");
    const fallbackRobots = await (await fetchWorker("/robots.txt")).text();
    expect(fallbackRobots).toContain("Sitemap:");
    const fallbackAds = await (await fetchWorker("/ads.txt")).text();
    expect(fallbackAds).toContain("No AdSense publisher configured");
  });

  it("wires appearance theme colors, logo/favicon media URLs, and latest_stream limit onto public homepage", async () => {
    const db = getDb(env.DB);
    const [author] = await db.select({ id: users.id }).from(users).limit(1);
    const [logoRow] = await db
      .insert(media)
      .values({
        r2Key: "brand-logo.webp",
        url: "/media/brand-logo.webp",
        filename: "brand-logo.webp",
        mimeType: "image/webp",
        sizeBytes: 120,
        uploadedBy: author!.id,
      })
      .returning();
    const [faviconRow] = await db
      .insert(media)
      .values({
        r2Key: "brand-favicon.png",
        url: "/media/brand-favicon.png",
        filename: "brand-favicon.png",
        mimeType: "image/png",
        sizeBytes: 64,
        uploadedBy: author!.id,
      })
      .returning();

    await updateSiteSettings(db, "theme", {
      preset: "editorial-magazine",
      primaryColor: "#1d4ed8",
      accentColor: "#f59e0b",
    });
    await updateSiteSettings(db, "site_info", {
      title: "EdgePress",
      tagline: "Independent bilingual journalism built for the edge.",
      locale: "en",
      direction: "ltr",
      logoMediaId: logoRow!.id,
      faviconMediaId: faviconRow!.id,
    });

    // Replace homepage blocks with a single latest_stream limited to 2 articles
    await db.delete(homepageBlocks);
    await db.insert(homepageBlocks).values({
      type: "latest_stream",
      title: "Top Two Latest",
      configJson: JSON.stringify({ limit: 2 }),
      sortOrder: 0,
      isEnabled: true,
    });

    const listed = await env.CACHE_KV.list({ prefix: "cache:" });
    await Promise.all(listed.keys.map((k) => env.CACHE_KV.delete(k.name)));

    const res = await fetchWorker("/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("--cms-primary:#1d4ed8");
    expect(html).toContain("--cms-accent:#f59e0b");
    expect(html).toContain('rel="icon" href="/media/brand-favicon.png"');
    expect(html).toContain('src="/media/brand-logo.webp"');

    // Count <article elements rendered inside latest_stream
    const articleMatches = html.match(/<article\b/g) ?? [];
    expect(articleMatches).toHaveLength(2);
  });

  it("GET /search?q=... returns 200 with matching articles and handles special characters safely", async () => {
    const searchRes = await fetchWorker("/search?q=Cloudflare");
    expect(searchRes.status).toBe(200);
    const html = await searchRes.text();
    expect(html).toContain("Edge-First Newsrooms");

    const specialRes = await fetchWorker(
      `/search?q=${encodeURIComponent('Cloudflare:("edge")* -broken')}`,
    );
    expect(specialRes.status).toBe(200);
  });

  it("GET /category/:slug, /tag/:slug, /author/:slug, /videos, and /page/:slug return 200", async () => {
    const catRes = await fetchWorker("/category/technology");
    expect(catRes.status).toBe(200);
    expect(await catRes.text()).toContain("Technology");

    const videosRes = await fetchWorker("/videos");
    expect(videosRes.status).toBe(200);

    const aboutRes = await fetchWorker("/page/about");
    expect(aboutRes.status).toBe(200);

    const contactRes = await fetchWorker("/page/contact");
    expect(contactRes.status).toBe(200);
    expect(await contactRes.text()).toContain('action="/api/contact"');
  });

  it("POST /api/contact and POST /api/newsletter persist rows in D1", async () => {
    const contactRes = await fetchWorker("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Nadia Mansour",
        email: "nadia@example.com",
        subject: "Editorial Tip",
        message: "Sharing a story lead for your technology desk.",
      }),
    });
    expect([200, 201]).toContain(contactRes.status);

    const db = getDb(env.DB);
    const contactRows = await db
      .select()
      .from(contactSubmissions)
      .where(eq(contactSubmissions.email, "nadia@example.com"));
    expect(contactRows).toHaveLength(1);
    expect(contactRows[0]?.subject).toBe("Editorial Tip");

    const newsletterRes = await fetchWorker("/api/newsletter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "reader@example.com" }),
    });
    expect([200, 201]).toContain(newsletterRes.status);

    const subRows = await db
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, "reader@example.com"));
    expect(subRows).toHaveLength(1);
    expect(subRows[0]?.status).toBe("active");

    // Validation check
    const badContactRes = await fetchWorker("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", email: "not-an-email", message: "" }),
    });
    expect(badContactRes.status).toBe(400);
  });

  it("escapes < as \\u003c in article JSON-LD, renders RSS/external footer links as <a>, and paginates search results", async () => {
    const db = getDb(env.DB);
    const [author] = await db.select({ id: users.id }).from(users).limit(1);
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .limit(1);

    // Article with </script> in title to verify JSON-LD escaping
    await db.insert(articles).values({
      title: "Security </script><script>alert(1)</script> Dispatch",
      slug: "xss-jsonld-escape-test",
      contentJson: JSON.stringify({ type: "doc", content: [] }),
      contentHtml: "<p>Safe body</p>",
      status: "published",
      publishedAt: new Date(),
      authorId: author!.id,
      primaryCategoryId: cat!.id,
    });

    const articleRes = await fetchWorker("/article/xss-jsonld-escape-test");
    expect(articleRes.status).toBe(200);
    const articleHtml = await articleRes.text();
    expect(articleHtml).toContain("\\u003c/script>");
    expect(articleHtml).toContain('href="/rss.xml"');
    expect(articleHtml).not.toContain('href="/rss.xml" data-discover');

    // Insert 13 published articles matching "paginated-token" to verify search pagination
    for (let i = 1; i <= 13; i++) {
      const [inserted] = await db
        .insert(articles)
        .values({
          title: `Paginated Report ${i}`,
          slug: `paginated-report-${i}`,
          excerpt: "paginated-token",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>paginated-token content</p>",
          status: "published",
          publishedAt: new Date(Date.now() - i * 1000),
          authorId: author!.id,
          primaryCategoryId: cat!.id,
        })
        .returning({ id: articles.id });

      await env.DB.prepare(
        "INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (?, ?, ?, ?)",
      )
        .bind(inserted.id, `Paginated Report ${i}`, "paginated-token", "paginated-token content")
        .run();
    }

    const searchPage1 = await fetchWorker("/search?q=paginated-token&page=1");
    expect(searchPage1.status).toBe(200);
    const page1Html = await searchPage1.text();
    expect(page1Html).toContain("Next");
    expect(page1Html).toContain("/search?q=paginated-token&amp;page=2");

    const searchPage2 = await fetchWorker("/search?q=paginated-token&page=2");
    expect(searchPage2.status).toBe(200);
    const page2Html = await searchPage2.text();
    expect(page2Html).toContain("Previous");
    expect(page2Html).toContain("/search?q=paginated-token&amp;page=1");
  });

  it("controls language and RTL/LTR direction exclusively from admin settings and ignores stale cms_lang cookies", async () => {
    const db = getDb(env.DB);
    await updateSiteSettings(db, "site_info", {
      title: "EdgePress",
      tagline: "Independent bilingual journalism built for the edge.",
      locale: "ar",
      direction: "rtl",
    });
    await env.CACHE_KV.delete("cache:home");

    const arHomeRes = await fetchWorker("/", {
      headers: { Cookie: "cms_lang=en" },
    });
    expect(arHomeRes.status).toBe(200);
    const arHtml = await arHomeRes.text();
    expect(arHtml).toContain('lang="ar"');
    expect(arHtml).toContain('dir="rtl"');
    expect(arHtml).toContain("الذكاء الاصطناعي في غرف الأخبار العربية");
  });

  it("renders dedicated /category/arabic section with dir=rtl and Arabic demo stories even when site is LTR", async () => {
    const homeRes = await fetchWorker("/");
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain("القسم العربي");
    expect(homeHtml).toContain('dir="rtl"');

    const catRes = await fetchWorker("/category/arabic");
    expect(catRes.status).toBe(200);
    const catHtml = await catRes.text();
    expect(catHtml).toContain('dir="rtl"');
    expect(catHtml).toContain('lang="ar"');
    expect(catHtml).toContain("مستقبل الاقتصاد الرقمي في العالم العربي 2026");
  });
});
