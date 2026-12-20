import { env } from "cloudflare:test";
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
  siteSettings,
  tags,
  users,
} from "../../app/db/schema";
import { hashPassword } from "../../app/lib/auth.server";
import { resolveVideoEmbed } from "../../app/lib/article-format";
import {
  calculateReadingTime,
  extractPlainText,
  sanitizeArticleHtml,
} from "../../app/lib/sanitize.server";
import { generateUniqueSlug, slugify } from "../../app/lib/slug";
import {
  createArticle,
  deleteArticle,
  getArticleBySlug,
  listArticles,
  listRevisions,
  restoreRevision,
  searchArticlesFts,
  updateArticle,
} from "../../app/services/articles.server";
import {
  deleteCategory,
  deletePage,
  deleteTag,
  getMenuByLocation,
  getPageBySlug,
  getSiteSettings,
  listCategories,
  listHomepageBlocks,
  listPages,
  listTags,
  saveHomepageBlocks,
  saveMenu,
  updateSiteSettings,
  upsertCategory,
  upsertPage,
  upsertTag,
} from "../../app/services/taxonomy.server";
import migrationSql from "../../drizzle/0001_init.sql?raw";

function splitSqlStatements(rawSql: string): string[] {
  return rawSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

describe("Content, Taxonomy & Search Services", () => {
  let authorId: number;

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
    await db.delete(tags);
    await db.delete(categories);
    await db.delete(menuItems);
    await db.delete(menus);
    await db.delete(homepageBlocks);
    await db.delete(pages);
    await db.delete(siteSettings);
    await db.delete(users);

    const [user] = await db
      .insert(users)
      .values({
        email: "editor@test.local",
        name: "Test Editor",
        slug: "test-editor",
        passwordHash: await hashPassword("secret-pass-123"),
        role: "editor",
        isActive: true,
      })
      .returning({ id: users.id });
    authorId = user.id;
  });

  describe("Slug generation (Arabic & duplicate collision)", () => {
    it("transliterates Arabic text to URL-safe ASCII and falls back on punctuation-only input", () => {
      const arabicSlug = slugify("أخبار اليوم العاجلة");
      expect(arabicSlug).toMatch(/^[a-z0-9-]+$/);
      expect(arabicSlug.length).toBeGreaterThan(3);

      const fallbackSlug = slugify("!!! ??? ...");
      expect(fallbackSlug).toMatch(/^post-[a-z0-9-]+$/);
    });

    it("creates unique slugs with -2, -3 suffixes on collision without UNIQUE errors", async () => {
      const db = getDb(env.DB);

      const first = await createArticle(
        db,
        env.DB,
        {
          title: "أخبار اليوم العاجلة",
          contentJson: JSON.stringify({
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "نص أول" }] },
            ],
          }),
          contentHtml: "<p>نص أول</p>",
          status: "published",
        },
        authorId,
      );

      const second = await createArticle(
        db,
        env.DB,
        {
          title: "أخبار اليوم العاجلة",
          contentJson: JSON.stringify({
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "نص ثان" }] },
            ],
          }),
          contentHtml: "<p>نص ثان</p>",
          status: "published",
        },
        authorId,
      );

      const thirdSlug = await generateUniqueSlug(
        db,
        "articles",
        "أخبار اليوم العاجلة",
      );

      expect(first.slug).toMatch(/^[a-z0-9-]+$/);
      expect(second.slug).toBe(`${first.slug}-2`);
      expect(thirdSlug).toBe(`${first.slug}-3`);
    });
  });

  describe("HTML Sanitization, Plain Text & Reading Time", () => {
    it("strips script, onerror, and javascript: URLs while preserving safe tags and text", () => {
      const dirty =
        '<p>Hi</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">x</a>';
      const clean = sanitizeArticleHtml(dirty);

      expect(clean).toContain("<p>Hi</p>");
      expect(clean).toContain("<img");
      expect(clean).toContain("<a");
      expect(clean).toContain(">x</a>");
      expect(clean.toLowerCase()).not.toContain("<script");
      expect(clean.toLowerCase()).not.toContain("onerror");
      expect(clean.toLowerCase()).not.toContain("javascript:");
    });

    it("strips untrusted iframes, srcdoc, and styles while allowing allowlisted HTTPS embeds", () => {
      const html =
        '<style>body{display:none}</style><iframe src="https://evil.example/embed"></iframe><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" onload="alert(1)" srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>';
      const clean = sanitizeArticleHtml(html);

      expect(clean).not.toContain("<style");
      expect(clean).not.toContain("evil.example");
      expect(clean).toContain("https://www.youtube.com/embed/dQw4w9WgXcQ");
      expect(clean).toContain(
        'sandbox="allow-scripts allow-same-origin allow-presentation"',
      );
      expect(clean).not.toContain("onload");
      expect(clean.toLowerCase()).not.toContain("srcdoc");
    });

    it("blocks whitespace-free XSS vectors, dangerous tags, and entity-obfuscated URL schemes", () => {
      const vectors = [
        '<img/onerror=alert(1) src=x>',
        '<svg/onload=alert(1)>',
        '<svg/onload=alert(1)/>',
        '<svg><script>alert(1)</script></svg>',
        '<math><mtext><script>alert(1)</script></mtext></math>',
        '<a href="x"onclick=alert(1)>click</a>',
        '<iframe/src="https://www.youtube.com/embed/abc"srcdoc="<script>alert(1)</script>"></iframe>',
        '<a href="javascript&Colon;alert(1)">bad1</a>',
        '<a href="java&Tab;script&NewLine;&Colon;alert(1)">bad2</a>',
        '<a href="&#x6a;&#97;vascript:alert(1)">bad3</a>',
        '<form action="https://evil.com"><input name="pw"><button>Send</button></form>',
        '<object data="https://evil.com/x.swf"></object>',
        '<embed src="https://evil.com/x.swf">',
        '<textarea>secret</textarea>',
        '<div style="background:url(javascript:alert(1))">safe</div>',
      ];

      for (const vector of vectors) {
        const clean = sanitizeArticleHtml(vector);
        const lower = clean.toLowerCase();
        expect(lower, vector).not.toContain("onerror");
        expect(lower, vector).not.toContain("onload");
        expect(lower, vector).not.toContain("onclick");
        expect(lower, vector).not.toContain("srcdoc");
        expect(lower, vector).not.toContain("javascript:");
        expect(lower, vector).not.toContain("<svg");
        expect(lower, vector).not.toContain("<math");
        expect(lower, vector).not.toContain("<script");
        expect(lower, vector).not.toContain("<form");
        expect(lower, vector).not.toContain("<input");
        expect(lower, vector).not.toContain("<button");
        expect(lower, vector).not.toContain("<object");
        expect(lower, vector).not.toContain("<embed");
        expect(lower, vector).not.toContain("<textarea");
        expect(lower, vector).not.toContain("style=");
      }

      expect(sanitizeArticleHtml('<a href="x"onclick=alert(1)>click</a>')).toBe(
        "<a>click</a>",
      );
      expect(sanitizeArticleHtml('<a href="javascript&Colon;alert(1)">bad1</a>')).toBe(
        "<a>bad1</a>",
      );
      expect(
        sanitizeArticleHtml('<a href="java&Tab;script&NewLine;&Colon;alert(1)">bad2</a>'),
      ).toBe("<a>bad2</a>");
      expect(sanitizeArticleHtml('<a href="&#x6a;&#97;vascript:alert(1)">bad3</a>')).toBe(
        "<a>bad3</a>",
      );
      expect(sanitizeArticleHtml('<div style="background:url(javascript:alert(1))">safe</div>')).toBe(
        "<div>safe</div>",
      );
      expect(
        sanitizeArticleHtml(
          '<iframe/src="https://www.youtube.com/embed/abc"srcdoc="<script>alert(1)</script>"></iframe>',
        ),
      ).toBe(
        '<iframe src="https://www.youtube.com/embed/abc" sandbox="allow-scripts allow-same-origin allow-presentation"></iframe>',
      );
      expect(sanitizeArticleHtml("<svg/onload=alert(1)>")).toBe("");
      expect(sanitizeArticleHtml("<img/onerror=alert(1) src=x>")).toBe("<img>");
    });

    it("preserves safe links, R2 video tags, and rejects spoofed video embed hosts", () => {
      const html =
        '<p><a href="https://example.com" target="_blank">ext</a> <a href="/news">rel</a> <a href="#top">hash</a> <a href="mailto:hi@example.com">mail</a></p>' +
        '<video controls src="/media/clip.mp4"></video>' +
        '<video controls><source src="/media/clip.webm" type="video/webm"></video>' +
        '<video controls src="/private/clip.mp4"></video>' +
        '<video controls src="javascript:alert(1)"></video>';
      const clean = sanitizeArticleHtml(html);

      expect(clean).toContain('href="https://example.com"');
      expect(clean).toContain('rel="noopener noreferrer"');
      expect(clean).toContain('href="/news"');
      expect(clean).toContain('href="#top"');
      expect(clean).toContain('href="mailto:hi@example.com"');
      expect(clean).toContain('<video controls src="/media/clip.mp4"></video>');
      expect(clean).toContain('<source src="/media/clip.webm" type="video/webm">');
      expect(clean).not.toContain("/private/clip.mp4");
      expect(clean.toLowerCase()).not.toContain("javascript:");

      expect(resolveVideoEmbed("https://evil-youtube.com/watch?v=123")).toBeNull();
      expect(resolveVideoEmbed("https://youtube.com.evil.com/watch?v=123")).toBeNull();
      expect(resolveVideoEmbed("https://evilvimeo.com/12345")).toBeNull();
      expect(resolveVideoEmbed("javascript://youtube.com/video.mp4")).toBeNull();
      expect(resolveVideoEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
        kind: "iframe",
        src: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      });
      expect(resolveVideoEmbed("https://vimeo.com/12345")).toEqual({
        kind: "iframe",
        src: "https://player.vimeo.com/video/12345",
      });
      expect(resolveVideoEmbed("/media/report.mp4")).toEqual({
        kind: "video",
        src: "/media/report.mp4",
      });
      expect(resolveVideoEmbed("https://cdn.example.com/clip.mp4")).toEqual({
        kind: "video",
        src: "https://cdn.example.com/clip.mp4",
      });
    });

    it("extracts plain text and calculates reading time", () => {
      const text = extractPlainText("<p>Hello <strong>world</strong>!</p><p>Second paragraph.</p>");
      expect(text).toContain("Hello world!");
      expect(text).toContain("Second paragraph.");
      expect(calculateReadingTime(text)).toBe(1);
      expect(calculateReadingTime("word ".repeat(450))).toBe(3);
    });
  });

  describe("Articles, Revisions & Restore", () => {
    it("records a revision on update and restores title and content via restoreRevision", async () => {
      const db = getDb(env.DB);
      const v1Json = JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Original body" }] },
          { type: "video", attrs: { src: "/media/demo.mp4", title: "Demo" } },
        ],
      });
      const v2Json = JSON.stringify({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Edited body" }] },
        ],
      });

      const created = await createArticle(
        db,
        env.DB,
        {
          title: "Initial Headline",
          contentJson: v1Json,
          contentHtml: "<p>Original body</p>",
          status: "published",
        },
        authorId,
      );

      const updated = await updateArticle(
        db,
        env.DB,
        created.id,
        {
          title: "Updated Headline",
          contentJson: v2Json,
          contentHtml: "<p>Edited body</p>",
        },
        authorId,
      );

      expect(updated.title).toBe("Updated Headline");

      const revisions = await listRevisions(db, created.id);
      expect(revisions).toHaveLength(1);
      expect(revisions[0]!.title).toBe("Initial Headline");
      expect(revisions[0]!.contentJson).toBe(v1Json);

      const restored = await restoreRevision(
        db,
        env.DB,
        created.id,
        revisions[0]!.id,
        authorId,
      );

      expect(restored.title).toBe("Initial Headline");
      expect(restored.contentJson).toBe(v1Json);
      expect(restored.contentHtml).toContain("Original body");
      expect(restored.contentHtml).toContain('<video controls src="/media/demo.mp4"');
    });

    it("filters articles and deletes from articles_fts on deleteArticle", async () => {
      const db = getDb(env.DB);
      const cat = await upsertCategory(db, { name: "Tech", slug: "tech" });
      const tag = await upsertTag(db, { name: "Edge", slug: "edge" });

      const article = await createArticle(
        db,
        env.DB,
        {
          title: "Cloudflare Workers Guide",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>Workers content</p>",
          status: "published",
          primaryCategoryId: cat.id,
          tagIds: [tag.id],
          isBreaking: true,
          isFeatured: true,
          videoUrl: "https://www.youtube.com/watch?v=123",
        },
        authorId,
      );

      const fetched = await getArticleBySlug(db, article.slug);
      expect(fetched?.id).toBe(article.id);
      expect(fetched?.categories.map((c) => c.slug)).toContain("tech");
      expect(fetched?.tags.map((t) => t.slug)).toContain("edge");

      const filtered = await listArticles(db, {
        status: "published",
        categorySlug: "tech",
        tagSlug: "edge",
        isBreaking: true,
        isFeatured: true,
        hasVideo: true,
      });
      expect(filtered.total).toBe(1);
      expect(filtered.items[0]!.id).toBe(article.id);

      // Updating categoryIds without passing primaryCategoryId must preserve primaryCategoryId in article_categories
      const secondaryCat = await upsertCategory(db, {
        name: "Cloud",
        slug: "cloud",
      });
      const updatedCats = await updateArticle(
        db,
        env.DB,
        article.id,
        { categoryIds: [secondaryCat.id] },
        authorId,
      );
      expect(updatedCats.primaryCategoryId).toBe(cat.id);
      expect(updatedCats.categories.map((c) => c.slug).sort()).toEqual([
        "cloud",
        "tech",
      ]);

      const stillInPrimary = await listArticles(db, {
        status: "published",
        categorySlug: "tech",
      });
      expect(stillInPrimary.total).toBe(1);
      expect(stillInPrimary.items[0]!.id).toBe(article.id);

      await deleteArticle(db, env.DB, article.id);
      const afterDelete = await getArticleBySlug(db, article.slug, true);
      expect(afterDelete).toBeNull();

      const ftsRow = await env.DB.prepare(
        "SELECT COUNT(*) as count FROM articles_fts WHERE article_id = ?",
      )
        .bind(article.id)
        .first<{ count: number }>();
      expect(Number(ftsRow?.count ?? 0)).toBe(0);
    });
  });

  describe("FTS5 Search Safety & Bilingual Queries", () => {
    it("handles special characters without throwing and matches Arabic & English articles", async () => {
      const db = getDb(env.DB);

      await createArticle(
        db,
        env.DB,
        {
          title: "Edge Computing Test Quote",
          excerpt: "Detailed look at quote handling",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>This test discusses quote and bad syntax safely.</p>",
          status: "published",
        },
        authorId,
      );

      await createArticle(
        db,
        env.DB,
        {
          title: "تقرير الحوسبة السحابية",
          excerpt: "نظرة على الشبكات العالمية",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>محتوى عربي عن البنية التحتية السحابية.</p>",
          status: "published",
        },
        authorId,
      );

      const trickyResult = await searchArticlesFts(
        db,
        env.DB,
        'test "quote * -bad',
      );
      expect(trickyResult.total).toBe(1);
      expect(trickyResult.items[0]!.title).toBe("Edge Computing Test Quote");

      const punctuationOnly = await searchArticlesFts(db, env.DB, '*** --- "()');
      expect(punctuationOnly).toEqual({ items: [], total: 0 });

      const arabicResult = await searchArticlesFts(db, env.DB, "السحابية");
      expect(arabicResult.total).toBe(1);
      expect(arabicResult.items[0]!.title).toBe("تقرير الحوسبة السحابية");
    });
  });

  describe("Taxonomy, Pages, Menus, Homepage Blocks & Settings", () => {
    it("round-trips categories, tags, pages, menus, homepage blocks, and site settings", async () => {
      const db = getDb(env.DB);

      const cat = await upsertCategory(db, {
        name: "Economy",
        description: "Markets and business",
        color: "#0ea5e9",
      });
      const cats = await listCategories(db);
      expect(cats.some((c) => c.id === cat.id && c.slug === "economy")).toBe(true);

      const tag = await upsertTag(db, { name: "Policy" });
      expect((await listTags(db)).some((t) => t.id === tag.id)).toBe(true);

      const page = await upsertPage(db, {
        title: "About Us",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: "<p>About</p><script>alert(1)</script>",
        status: "published",
        template: "default",
      });
      expect(page.contentHtml).not.toContain("<script");
      expect((await getPageBySlug(db, page.slug))?.id).toBe(page.id);
      expect((await listPages(db, "published")).length).toBe(1);

      await saveMenu(db, "header", [
        { label: "Home", urlOrRef: "/", sortOrder: 0 },
        { label: "Economy", urlOrRef: "/category/economy", sortOrder: 1 },
      ]);
      const headerMenu = await getMenuByLocation(db, "header");
      expect(headerMenu?.items).toHaveLength(2);
      expect(headerMenu?.items[1]!.label).toBe("Economy");

      await saveHomepageBlocks(db, [
        { type: "breaking_bar", title: "Breaking", sortOrder: 0, isEnabled: true },
        { type: "ad_slot", title: "Ad", sortOrder: 1, isEnabled: false },
      ]);
      expect(await listHomepageBlocks(db, true)).toHaveLength(1);
      expect(await listHomepageBlocks(db, false)).toHaveLength(2);

      await updateSiteSettings(db, "site", {
        name: "My Newsroom",
        defaultLocale: "ar",
      });
      const settings = await getSiteSettings(db);
      expect(settings.site).toEqual({
        name: "My Newsroom",
        defaultLocale: "ar",
      });

      await deletePage(db, page.id);
      await deleteTag(db, tag.id);
      await deleteCategory(db, cat.id);
      expect(await listCategories(db)).toHaveLength(0);
    });
  });
});
