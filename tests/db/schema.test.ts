import { env } from "cloudflare:test";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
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

describe("D1 schema and FTS5 search", () => {
  beforeAll(async () => {
    const statements = splitSqlStatements(migrationSql);
    for (const stmt of statements) {
      await env.DB.prepare(stmt).run();
    }
  });

  it("exports all expected Drizzle tables", () => {
    expect(users).toBeDefined();
    expect(sessions).toBeDefined();
    expect(categories).toBeDefined();
    expect(tags).toBeDefined();
    expect(media).toBeDefined();
    expect(articles).toBeDefined();
    expect(articleCategories).toBeDefined();
    expect(articleTags).toBeDefined();
    expect(articleRevisions).toBeDefined();
    expect(pages).toBeDefined();
    expect(menus).toBeDefined();
    expect(menuItems).toBeDefined();
    expect(homepageBlocks).toBeDefined();
    expect(siteSettings).toBeDefined();
    expect(contactSubmissions).toBeDefined();
    expect(newsletterSubscribers).toBeDefined();
    expect(redirects).toBeDefined();
  });

  it("inserts user, category, article and queries articles_fts via MATCH", async () => {
    const db = getDb(env.DB);

    const [insertedUser] = await db
      .insert(users)
      .values({
        email: "editor@example.com",
        name: "Amina Reporter",
        slug: "amina-reporter",
        passwordHash: "pbkdf2$salt$hash",
        role: "editor",
      })
      .returning();

    expect(insertedUser.id).toBeGreaterThan(0);
    expect(insertedUser.isActive).toBe(true);

    const [insertedCategory] = await db
      .insert(categories)
      .values({
        name: "Technology",
        slug: "technology",
        description: "Tech news and analysis",
        color: "#0f766e",
        externalId: "wp-cat-12",
      })
      .returning();

    expect(insertedCategory.id).toBeGreaterThan(0);
    expect(insertedCategory.externalId).toBe("wp-cat-12");

    const [insertedArticle] = await db
      .insert(articles)
      .values({
        title: "Cloudflare Workers Editorial Launch",
        slug: "cloudflare-workers-editorial-launch",
        subtitle: "Edge-first publishing",
        excerpt: "Fast serverless publishing with D1 and FTS5 search.",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: "<p>Fast serverless publishing with D1 and FTS5 search.</p>",
        status: "published",
        publishedAt: new Date(),
        authorId: insertedUser.id,
        primaryCategoryId: insertedCategory.id,
        isBreaking: true,
        isFeatured: true,
        externalId: "blogger-post-99",
      })
      .returning();

    expect(insertedArticle.id).toBeGreaterThan(0);
    expect(insertedArticle.viewCount).toBe(0);
    expect(insertedArticle.readingTimeMin).toBe(1);
    expect(insertedArticle.externalId).toBe("blogger-post-99");

    await db.run(
      sql`INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (${insertedArticle.id}, ${insertedArticle.title}, ${insertedArticle.excerpt ?? ""}, ${"Serverless publishing with D1 and FTS5 full text search."})`,
    );

    const ftsResult = await env.DB.prepare(
      "SELECT article_id FROM articles_fts WHERE articles_fts MATCH ?",
    )
      .bind("serverless")
      .all<{ article_id: number }>();

    expect(ftsResult.results.length).toBe(1);
    expect(Number(ftsResult.results[0].article_id)).toBe(insertedArticle.id);
  });

  it("supports redirects, revisions cascade delete, and importer external_id columns", async () => {
    const db = getDb(env.DB);

    const [author] = await db
      .insert(users)
      .values({
        email: "author@example.com",
        name: "Tariq Writer",
        slug: "tariq-writer",
        passwordHash: "pbkdf2$salt$hash",
        role: "author",
      })
      .returning();

    const [category] = await db
      .insert(categories)
      .values({
        name: "News",
        slug: "news",
      })
      .returning();

    const [article] = await db
      .insert(articles)
      .values({
        title: "Breaking Story",
        slug: "breaking-story",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        contentHtml: "<p>Breaking</p>",
        authorId: author.id,
        primaryCategoryId: category.id,
      })
      .returning();

    const [revision] = await db
      .insert(articleRevisions)
      .values({
        articleId: article.id,
        title: "Draft Title",
        contentJson: JSON.stringify({ type: "doc", content: [] }),
        savedBy: author.id,
      })
      .returning();

    expect(revision.id).toBeGreaterThan(0);

    const [page] = await db
      .insert(pages)
      .values({
        title: "About Us",
        slug: "about",
        template: "default",
        contentJson: "{}",
        contentHtml: "<p>About</p>",
        status: "published",
        externalId: "wp-page-5",
      })
      .returning();

    expect(page.externalId).toBe("wp-page-5");

    const [redirect] = await db
      .insert(redirects)
      .values({
        fromPath: "/2025/01/old-post.html",
        toPath: "/article/breaking-story",
        statusCode: 301,
      })
      .returning();

    expect(redirect.statusCode).toBe(301);

    const [tag] = await db
      .insert(tags)
      .values({ name: "Cloudflare", slug: "cloudflare" })
      .returning();

    await db
      .insert(articleCategories)
      .values({ articleId: article.id, categoryId: category.id });
    await db
      .insert(articleTags)
      .values({ articleId: article.id, tagId: tag.id });

    await db.delete(articles).where(eq(articles.id, article.id));
    const remainingRevisions = await db
      .select()
      .from(articleRevisions)
      .where(eq(articleRevisions.articleId, article.id));

    expect(remainingRevisions).toHaveLength(0);
  });

  it("supports sessions, media, menus, homepage blocks, settings, inbox, and Arabic FTS5", async () => {
    const db = getDb(env.DB);

    const [user] = await db
      .insert(users)
      .values({
        email: "admin@example.com",
        name: "Site Admin",
        slug: "site-admin",
        passwordHash: "pbkdf2$salt$hash",
        role: "admin",
      })
      .returning();

    const [session] = await db
      .insert(sessions)
      .values({
        userId: user.id,
        tokenHash: "sha256-token-hash",
        expiresAt: new Date(Date.now() + 3600_000),
      })
      .returning();
    expect(session.userId).toBe(user.id);

    const [uploaded] = await db
      .insert(media)
      .values({
        r2Key: "2026/12/cover-hero.webp",
        variantsJson: JSON.stringify({
          thumb: "2026/12/cover-thumb.webp",
          card: "2026/12/cover-card.webp",
          hero: "2026/12/cover-hero.webp",
        }),
        url: "/media/2026/12/cover-hero.webp",
        filename: "cover.webp",
        mimeType: "image/webp",
        sizeBytes: 24576,
        width: 1400,
        height: 800,
        uploadedBy: user.id,
      })
      .returning();
    expect(uploaded.id).toBeGreaterThan(0);

    const [headerMenu] = await db
      .insert(menus)
      .values({ location: "header", name: "Main Navigation" })
      .returning();

    const [menuItem] = await db
      .insert(menuItems)
      .values({
        menuId: headerMenu.id,
        label: "Home",
        urlOrRef: "/",
        sortOrder: 0,
      })
      .returning();
    expect(menuItem.target).toBe("_self");

    const [block] = await db
      .insert(homepageBlocks)
      .values({
        type: "hero_spotlight",
        title: "Top Stories",
        configJson: JSON.stringify({ count: 5 }),
        sortOrder: 1,
      })
      .returning();
    expect(block.isEnabled).toBe(true);

    const [setting] = await db
      .insert(siteSettings)
      .values({
        key: "locale",
        valueJson: JSON.stringify({ locale: "ar", dir: "rtl" }),
      })
      .returning();
    expect(setting.key).toBe("locale");

    const [submission] = await db
      .insert(contactSubmissions)
      .values({
        name: "Reader",
        email: "reader@example.com",
        subject: "Tip",
        message: "Great portal!",
      })
      .returning();
    expect(submission.status).toBe("unread");

    const [subscriber] = await db
      .insert(newsletterSubscribers)
      .values({ email: "sub@example.com" })
      .returning();
    expect(subscriber.status).toBe("active");

    const [arArticle] = await db
      .insert(articles)
      .values({
        title: "أخبار التقنية الحديثة",
        slug: "modern-tech-news",
        excerpt: "تغطية شاملة لأحدث التطورات",
        contentJson: "{}",
        contentHtml: "<p>تغطية شاملة</p>",
        authorId: user.id,
        status: "published",
      })
      .returning();

    await db.run(
      sql`INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (${arArticle.id}, ${arArticle.title}, ${arArticle.excerpt ?? ""}, ${"تغطية شاملة لأحدث التطورات التقنية"})`,
    );

    const arFtsResult = await env.DB.prepare(
      "SELECT article_id FROM articles_fts WHERE articles_fts MATCH ?",
    )
      .bind("التقنية")
      .all<{ article_id: number }>();

    expect(arFtsResult.results).toHaveLength(1);
    expect(Number(arFtsResult.results[0].article_id)).toBe(arArticle.id);
  });
});
