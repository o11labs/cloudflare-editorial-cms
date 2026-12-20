import { env } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "../../app/db/client";
import {
  articleCategories,
  articles,
  articleTags,
  categories,
  media,
  sessions,
  users,
} from "../../app/db/schema";
import { createSession, hashPassword } from "../../app/lib/auth.server";
import {
  CACHE_KEYS,
  purgeContentCache,
  withEdgeCache,
} from "../../app/lib/cache.server";
import {
  recordArticleView,
  runScheduledTasks,
} from "../../app/services/cron.server";
import {
  ALLOWED_MEDIA_MIMES,
  deleteMedia,
  listMedia,
  uploadMediaVariants,
} from "../../app/services/media.server";
import migrationSql from "../../drizzle/0001_init.sql?raw";
import worker from "../../workers/app";

function splitSqlStatements(rawSql: string): string[] {
  return rawSql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

function createExecutionContext(): ExecutionContext {
  return {
    waitUntil: () => {},
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
}

async function clearKvNamespace(kv: KVNamespace) {
  let cursor: string | undefined;
  do {
    const listed = await kv.list({ cursor });
    await Promise.all(listed.keys.map((k) => kv.delete(k.name)));
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

async function clearR2Bucket(bucket: R2Bucket) {
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ cursor });
    if (listed.objects.length > 0) {
      await bucket.delete(listed.objects.map((obj) => obj.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

describe("Edge Cache, R2 Media Variants & View-Count / Scheduled Cron", () => {
  let userId: number;
  let sessionCookie: string;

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
    await db.delete(media);
    await db.delete(sessions);
    await db.delete(users);
    await clearKvNamespace(env.CACHE_KV);
    await clearR2Bucket(env.MEDIA_BUCKET!);

    const [user] = await db
      .insert(users)
      .values({
        email: "author@test.local",
        name: "Test Author",
        slug: "test-author",
        passwordHash: await hashPassword("secret-pass-123"),
        role: "author",
        isActive: true,
      })
      .returning({ id: users.id });
    userId = user!.id;

    const { cookie } = await createSession(db, userId, env.SESSION_SECRET);
    sessionCookie = cookie.split(";")[0]!;
  });

  describe("R2 Media Variants & Routes", () => {
    it("returns 401 for unauthenticated POST /api/admin/media/upload", async () => {
      const formData = new FormData();
      formData.set(
        "original",
        new File([new Uint8Array([1, 2, 3])], "photo.webp", {
          type: "image/webp",
        }),
      );

      const req = new Request("https://cms.test/api/admin/media/upload", {
        method: "POST",
        body: formData,
      });

      const res = await worker.fetch(req, env, createExecutionContext());
      expect(res.status).toBe(401);
    });

    it("stores thumb/card/hero/original variants in R2 and D1 on authenticated upload, and serves GET /media/:key with immutable Cache-Control and nosniff", async () => {
      // Minimal valid RIFF/WEBP header magic bytes
      const webpOriginal = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x0c, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
        0x56, 0x50, 0x38, 0x20,
      ]);
      const formData = new FormData();
      formData.set(
        "original",
        new File([webpOriginal], "hero-shot.webp", {
          type: "image/webp",
        }),
      );
      formData.set(
        "thumb",
        new File([webpOriginal], "thumb.webp", {
          type: "image/webp",
        }),
      );
      formData.set(
        "card",
        new File([webpOriginal], "card.webp", {
          type: "image/webp",
        }),
      );
      formData.set(
        "hero",
        new File([webpOriginal], "hero.webp", {
          type: "image/webp",
        }),
      );
      formData.set("altText", "Sunset over the city");
      formData.set("caption", "Evening view");
      formData.set("width", "1200");
      formData.set("height", "800");

      const uploadReq = new Request("https://cms.test/api/admin/media/upload", {
        method: "POST",
        headers: {
          Cookie: sessionCookie,
        },
        body: formData,
      });

      const uploadRes = await worker.fetch(
        uploadReq,
        env,
        createExecutionContext(),
      );
      expect(uploadRes.status).toBe(201);

      const payload = (await uploadRes.json()) as {
        media: {
          id: number;
          r2Key: string;
          url: string;
          variantsJson: string | null;
          mimeType: string;
          width: number | null;
          height: number | null;
          altText: string | null;
          caption: string | null;
        };
      };

      expect(payload.media.mimeType).toBe("image/webp");
      expect(payload.media.width).toBe(1200);
      expect(payload.media.height).toBe(800);
      expect(payload.media.altText).toBe("Sunset over the city");
      expect(payload.media.caption).toBe("Evening view");
      expect(payload.media.variantsJson).toBeTruthy();

      const variants = JSON.parse(payload.media.variantsJson!) as Record<
        string,
        { key: string; url: string }
      >;
      expect(variants.original?.key).toBe(payload.media.r2Key);
      expect(variants.thumb?.key).toBeTruthy();
      expect(variants.card?.key).toBeTruthy();
      expect(variants.hero?.key).toBeTruthy();

      for (const variantKey of [
        variants.original!.key,
        variants.thumb!.key,
        variants.card!.key,
        variants.hero!.key,
      ]) {
        const obj = await env.MEDIA_BUCKET!.head(variantKey);
        expect(obj).not.toBeNull();
      }

      const db = getDb(env.DB);
      const listed = await listMedia(db);
      expect(listed).toHaveLength(1);
      expect(listed[0]?.id).toBe(payload.media.id);

      const mediaRes = await worker.fetch(
        new Request(`https://cms.test${payload.media.url}`),
        env,
        createExecutionContext(),
      );
      expect(mediaRes.status).toBe(200);
      expect(mediaRes.headers.get("Content-Type")).toBe("image/webp");
      expect(mediaRes.headers.get("Cache-Control")).toBe(
        "public, max-age=31536000, immutable",
      );
      expect(mediaRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
      const bodyBytes = new Uint8Array(await mediaRes.arrayBuffer());
      expect(Array.from(bodyBytes)).toEqual(Array.from(webpOriginal));

      const missingRes = await worker.fetch(
        new Request("https://cms.test/media/non-existent-key.webp"),
        env,
        createExecutionContext(),
      );
      expect(missingRes.status).toBe(404);

      await deleteMedia(env.MEDIA_BUCKET!, db, payload.media.id);
      expect(await listMedia(db)).toHaveLength(0);
      for (const variantKey of [
        variants.original!.key,
        variants.thumb!.key,
        variants.card!.key,
        variants.hero!.key,
      ]) {
        expect(await env.MEDIA_BUCKET!.head(variantKey)).toBeNull();
      }
    });

    it("rejects mismatched magic bytes (400) and oversized uploads (413) on POST /api/admin/media/upload", async () => {
      // Spoofed WebP content
      const spoofed = new FormData();
      spoofed.set(
        "original",
        new File([new TextEncoder().encode("<script>alert(1)</script>")], "fake.webp", {
          type: "image/webp",
        }),
      );
      const spoofRes = await worker.fetch(
        new Request("https://cms.test/api/admin/media/upload", {
          method: "POST",
          headers: { Cookie: sessionCookie },
          body: spoofed,
        }),
        env,
        createExecutionContext(),
      );
      expect(spoofRes.status).toBe(400);

      // Oversized image (> 10 MB)
      const bigBytes = new Uint8Array(10 * 1024 * 1024 + 1);
      bigBytes[0] = 0xff;
      bigBytes[1] = 0xd8;
      bigBytes[2] = 0xff;
      const oversized = new FormData();
      oversized.set(
        "original",
        new File([bigBytes], "huge.jpg", { type: "image/jpeg" }),
      );
      const bigRes = await worker.fetch(
        new Request("https://cms.test/api/admin/media/upload", {
          method: "POST",
          headers: { Cookie: sessionCookie },
          body: oversized,
        }),
        env,
        createExecutionContext(),
      );
      expect(bigRes.status).toBe(413);
    });

    it("rejects unsupported mime types in uploadMediaVariants", async () => {
      expect(ALLOWED_MEDIA_MIMES).toContain("image/webp");
      expect(ALLOWED_MEDIA_MIMES).toContain("video/mp4");

      const db = getDb(env.DB);
      await expect(
        uploadMediaVariants(
          env.MEDIA_BUCKET!,
          db,
          {
            filename: "script.svg",
            mimeType: "image/svg+xml",
            variants: { original: new Uint8Array([1, 2, 3]) },
          },
          userId,
        ),
      ).rejects.toThrow(/unsupported/i);
    });
  });

  describe("KV Edge Cache & Invalidation", () => {
    it("caches fetcher result in KV and purgeContentCache clears home, article, category, sitemap.xml, and rss.xml keys", async () => {
      const fetcher = vi.fn(async () => ({ headline: "Breaking News" }));

      const first = await withEdgeCache(
        env.CACHE_KV,
        CACHE_KEYS.home(),
        120,
        fetcher,
      );
      const second = await withEdgeCache(
        env.CACHE_KV,
        CACHE_KEYS.home(),
        120,
        fetcher,
      );

      expect(first).toEqual({ headline: "Breaking News" });
      expect(second).toEqual({ headline: "Breaking News" });
      expect(fetcher).toHaveBeenCalledTimes(1);

      await env.CACHE_KV.put(CACHE_KEYS.article("my-story"), JSON.stringify({ id: 1 }));
      await env.CACHE_KV.put(CACHE_KEYS.category("politics"), JSON.stringify({ id: 2 }));
      await env.CACHE_KV.put(CACHE_KEYS.page("about"), JSON.stringify({ id: 3 }));
      await env.CACHE_KV.put(CACHE_KEYS.sitemap(), "<urlset/>");
      await env.CACHE_KV.put(CACHE_KEYS.rss(), "<rss/>");

      await purgeContentCache(env.CACHE_KV, {
        articleSlugs: ["my-story"],
        categorySlugs: ["politics"],
        pageSlugs: ["about"],
      });

      expect(await env.CACHE_KV.get(CACHE_KEYS.home())).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.article("my-story"))).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.category("politics"))).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.page("about"))).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.sitemap())).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.rss())).toBeNull();
    });
  });

  describe("View-Count Beacon & Scheduled Cron", () => {
    it("publishes due scheduled articles, purges cache, and flushes buffered KV view counts to D1", async () => {
      const db = getDb(env.DB);
      const pastDate = new Date(Date.now() - 60_000);
      const futureDate = new Date(Date.now() + 3_600_000);

      const [dueArticle] = await db
        .insert(articles)
        .values({
          title: "Scheduled Due Article",
          slug: "scheduled-due-article",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>Due</p>",
          status: "scheduled",
          scheduledAt: pastDate,
          authorId: userId,
          viewCount: 5,
        })
        .returning({ id: articles.id });

      const [futureArticle] = await db
        .insert(articles)
        .values({
          title: "Scheduled Future Article",
          slug: "scheduled-future-article",
          contentJson: JSON.stringify({ type: "doc", content: [] }),
          contentHtml: "<p>Future</p>",
          status: "scheduled",
          scheduledAt: futureDate,
          authorId: userId,
          viewCount: 0,
        })
        .returning({ id: articles.id });

      await env.CACHE_KV.put(CACHE_KEYS.home(), JSON.stringify({ stale: true }));
      await env.CACHE_KV.put(CACHE_KEYS.sitemap(), "<urlset/>");

      const viewRes1 = await worker.fetch(
        new Request(`https://cms.test/api/articles/${dueArticle!.id}/view`, {
          method: "POST",
        }),
        env,
        createExecutionContext(),
      );
      expect(viewRes1.status).toBe(200);

      await recordArticleView(env.CACHE_KV, dueArticle!.id);
      await recordArticleView(env.CACHE_KV, dueArticle!.id);

      expect(await env.CACHE_KV.get(`views:article:${dueArticle!.id}`)).toBe("3");

      const result = await runScheduledTasks(env);
      expect(result.publishedCount).toBe(1);
      expect(result.flushedViewArticles).toBe(1);

      const [updatedDue] = await db
        .select()
        .from(articles)
        .where(eq(articles.id, dueArticle!.id));
      expect(updatedDue?.status).toBe("published");
      expect(updatedDue?.publishedAt).not.toBeNull();
      expect(updatedDue?.viewCount).toBe(8);

      const ftsMatch = await env.DB.prepare(
        "SELECT article_id, title FROM articles_fts WHERE articles_fts MATCH ?",
      )
        .bind('"Scheduled"')
        .first<{ article_id: number; title: string }>();
      expect(ftsMatch?.article_id).toBe(dueArticle!.id);
      expect(ftsMatch?.title).toBe("Scheduled Due Article");

      const [updatedFuture] = await db
        .select()
        .from(articles)
        .where(eq(articles.id, futureArticle!.id));
      expect(updatedFuture?.status).toBe("scheduled");

      expect(await env.CACHE_KV.get(CACHE_KEYS.home())).toBeNull();
      expect(await env.CACHE_KV.get(CACHE_KEYS.sitemap())).toBeNull();
      expect(
        await env.CACHE_KV.get(`views:article:${dueArticle!.id}`),
      ).toBeNull();
    });
  });
});
