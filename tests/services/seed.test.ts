import { env } from "cloudflare:test";
import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "../../app/db/client";
import {
  articleCategories,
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
import { hashPassword, verifyPassword } from "../../app/lib/auth.server";
import { seedDemoData } from "../../app/services/seed.server";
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

describe("Demo seed service", () => {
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
    await db.delete(tags);
    await db.delete(categories);
    await db.delete(menuItems);
    await db.delete(menus);
    await db.delete(homepageBlocks);
    await db.delete(pages);
    await db.delete(siteSettings);
    await db.delete(sessions);
    await db.delete(users);
  });

  it("seeds full bilingual demo data on first call and is idempotent on second call", async () => {
    const db = getDb(env.DB);

    const firstResult = await seedDemoData(db, env.DB);
    expect(firstResult).toEqual({ seeded: true });

    const seededUsers = await db.select().from(users);
    const seededCategories = await db.select().from(categories);
    const seededTags = await db.select().from(tags);
    const seededArticles = await db.select().from(articles);
    const seededArticleCategories = await db.select().from(articleCategories);
    const seededArticleTags = await db.select().from(articleTags);
    const seededPages = await db.select().from(pages);
    const seededMenus = await db.select().from(menus);
    const seededMenuItems = await db.select().from(menuItems);
    const seededBlocks = await db.select().from(homepageBlocks);
    const seededSettings = await db.select().from(siteSettings);
    const ftsCountRow = await env.DB.prepare(
      "SELECT COUNT(*) as count FROM articles_fts",
    ).first<{ count: number }>();

    expect(seededUsers.length).toBeGreaterThanOrEqual(1);
    expect(seededCategories.length).toBeGreaterThanOrEqual(5);
    expect(seededTags.length).toBeGreaterThanOrEqual(5);
    expect(seededArticles.length).toBeGreaterThanOrEqual(6);
    expect(seededArticleCategories.length).toBeGreaterThanOrEqual(
      seededArticles.length,
    );
    expect(seededArticleTags.length).toBeGreaterThanOrEqual(
      seededArticles.length,
    );
    expect(seededPages.length).toBeGreaterThanOrEqual(4);
    expect(Number(ftsCountRow?.count ?? 0)).toBe(
      seededArticles.filter((a) => a.status === "published").length,
    );

    // Article requirements: breaking, >= 2 featured, videoUrl, bilingual EN + AR, valid TipTap JSON
    expect(seededArticles.some((a) => a.isBreaking)).toBe(true);
    expect(seededArticles.filter((a) => a.isFeatured).length).toBeGreaterThanOrEqual(2);
    expect(seededArticles.some((a) => Boolean(a.videoUrl))).toBe(true);
    expect(seededArticles.some((a) => /[\u0600-\u06FF]/.test(a.title))).toBe(true);
    expect(seededArticles.some((a) => /[A-Za-z]/.test(a.title))).toBe(true);

    for (const article of seededArticles) {
      const parsed = JSON.parse(article.contentJson) as {
        type?: string;
        content?: unknown[];
      };
      expect(parsed.type).toBe("doc");
      expect(Array.isArray(parsed.content)).toBe(true);
      expect(parsed.content!.length).toBeGreaterThan(0);
      expect(article.contentHtml.trim().length).toBeGreaterThan(0);
      expect(article.authorId).toBeGreaterThan(0);
      expect(article.primaryCategoryId).toBeGreaterThan(0);
    }

    // FTS5 search verification for English and Arabic articles
    const englishFts = await env.DB.prepare(
      "SELECT article_id FROM articles_fts WHERE articles_fts MATCH ?",
    )
      .bind("workers")
      .all<{ article_id: number }>();
    expect(englishFts.results.length).toBeGreaterThanOrEqual(1);

    const arabicFts = await env.DB.prepare(
      "SELECT article_id FROM articles_fts WHERE articles_fts MATCH ?",
    )
      .bind("الذكاء")
      .all<{ article_id: number }>();
    expect(arabicFts.results.length).toBeGreaterThanOrEqual(1);

    // Pages requirements
    const pageSlugs = new Set(seededPages.map((p) => p.slug));
    expect(pageSlugs.has("about")).toBe(true);
    expect(pageSlugs.has("editorial-policy")).toBe(true);
    expect(pageSlugs.has("privacy")).toBe(true);
    expect(pageSlugs.has("contact")).toBe(true);
    const contactPage = seededPages.find((p) => p.slug === "contact");
    expect(contactPage?.template).toBe("contact");

    // Menus requirements
    const menuLocations = new Set(seededMenus.map((m) => m.location));
    expect(menuLocations.has("header")).toBe(true);
    expect(menuLocations.has("footer")).toBe(true);
    expect(menuLocations.has("social")).toBe(true);
    for (const menu of seededMenus) {
      expect(
        seededMenuItems.some((item) => item.menuId === menu.id),
      ).toBe(true);
    }

    // Homepage blocks requirements
    const blockTypes = new Set(seededBlocks.map((b) => b.type));
    expect(blockTypes.has("breaking_bar")).toBe(true);
    expect(blockTypes.has("hero_spotlight")).toBe(true);
    expect(blockTypes.has("category_grid")).toBe(true);
    expect(blockTypes.has("latest_stream")).toBe(true);
    expect(blockTypes.has("video_strip")).toBe(true);
    expect(blockTypes.has("ad_slot")).toBe(true);
    expect(blockTypes.has("newsletter_cta")).toBe(true);

    // Site settings requirements
    const settingsMap = new Map(
      seededSettings.map((s) => [s.key, JSON.parse(s.valueJson)]),
    );
    expect(settingsMap.has("site_info")).toBe(true);
    expect(settingsMap.has("theme")).toBe(true);
    expect(settingsMap.has("monetization")).toBe(true);
    expect(settingsMap.has("social")).toBe(true);
    expect(settingsMap.get("theme")?.preset).toBe("editorial-magazine");

    // Second call must be idempotent and not duplicate any rows
    const secondResult = await seedDemoData(db, env.DB);
    expect(secondResult).toEqual({ seeded: false });

    const [
      usersAfter,
      categoriesAfter,
      tagsAfter,
      articlesAfter,
      pagesAfter,
      menusAfter,
      menuItemsAfter,
      blocksAfter,
      settingsAfter,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(users),
      db.select({ count: sql<number>`count(*)` }).from(categories),
      db.select({ count: sql<number>`count(*)` }).from(tags),
      db.select({ count: sql<number>`count(*)` }).from(articles),
      db.select({ count: sql<number>`count(*)` }).from(pages),
      db.select({ count: sql<number>`count(*)` }).from(menus),
      db.select({ count: sql<number>`count(*)` }).from(menuItems),
      db.select({ count: sql<number>`count(*)` }).from(homepageBlocks),
      db.select({ count: sql<number>`count(*)` }).from(siteSettings),
    ]);
    const ftsAfterRow = await env.DB.prepare(
      "SELECT COUNT(*) as count FROM articles_fts",
    ).first<{ count: number }>();

    expect(Number(usersAfter[0]?.count)).toBe(seededUsers.length);
    expect(Number(categoriesAfter[0]?.count)).toBe(seededCategories.length);
    expect(Number(tagsAfter[0]?.count)).toBe(seededTags.length);
    expect(Number(articlesAfter[0]?.count)).toBe(seededArticles.length);
    expect(Number(pagesAfter[0]?.count)).toBe(seededPages.length);
    expect(Number(menusAfter[0]?.count)).toBe(seededMenus.length);
    expect(Number(menuItemsAfter[0]?.count)).toBe(seededMenuItems.length);
    expect(Number(blocksAfter[0]?.count)).toBe(seededBlocks.length);
    expect(Number(settingsAfter[0]?.count)).toBe(seededSettings.length);
    expect(Number(ftsAfterRow?.count ?? 0)).toBe(Number(ftsCountRow?.count ?? 0));
  });

  it("creates an admin user when users is empty and admin options are provided", async () => {
    const db = getDb(env.DB);

    const result = await seedDemoData(db, env.DB, {
      adminEmail: "chief@newsroom.test",
      adminPassword: "super-secure-password-123",
    });

    expect(result).toEqual({ seeded: true });

    const allUsers = await db.select().from(users);
    const admin = allUsers.find((u) => u.email === "chief@newsroom.test");
    expect(admin).toBeDefined();
    expect(admin?.role).toBe("admin");
    await expect(
      verifyPassword("super-secure-password-123", admin!.passwordHash),
    ).resolves.toBe(true);

    const seededArticles = await db.select().from(articles);
    expect(seededArticles.length).toBeGreaterThanOrEqual(6);
    expect(seededArticles.every((a) => a.authorId === admin!.id)).toBe(true);
  });

  it("reuses an existing user as authorId when users table is not empty", async () => {
    const db = getDb(env.DB);

    const [existingAdmin] = await db
      .insert(users)
      .values({
        email: "existing-admin@newsroom.test",
        name: "Existing Admin",
        slug: "existing-admin",
        passwordHash: await hashPassword("existing-pass-123"),
        role: "admin",
        isActive: true,
      })
      .returning();

    const result = await seedDemoData(db, env.DB);
    expect(result).toEqual({ seeded: true });

    const allUsers = await db.select().from(users);
    expect(allUsers.length).toBe(1);

    const seededArticles = await db.select().from(articles);
    expect(seededArticles.every((a) => a.authorId === existingAdmin.id)).toBe(
      true,
    );
  });

  it("returns { seeded: false } when categories already exist", async () => {
    const db = getDb(env.DB);

    await db.insert(categories).values({
      name: "Existing Category",
      slug: "existing-category",
    });

    const result = await seedDemoData(db, env.DB);
    expect(result).toEqual({ seeded: false });

    const allArticles = await db.select().from(articles);
    expect(allArticles.length).toBe(0);
  });
});
