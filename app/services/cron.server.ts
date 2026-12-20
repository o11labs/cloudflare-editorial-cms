import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { getDb } from "~/db/client";
import { articles } from "~/db/schema";
import { purgeContentCache } from "~/lib/cache.server";
import { syncArticleFts } from "~/services/articles.server";
import type { Env } from "../../workers/env";

const VIEW_KEY_PREFIX = "views:article:";

function viewKey(articleId: number): string {
  return `${VIEW_KEY_PREFIX}${articleId}`;
}

/**
 * Increment the buffered view counter for an article in Cloudflare KV.
 */
export async function recordArticleView(
  kv: KVNamespace,
  articleId: number,
): Promise<void> {
  if (!Number.isInteger(articleId) || articleId <= 0) {
    throw new Error("Invalid articleId");
  }

  const key = viewKey(articleId);
  const currentRaw = await kv.get(key, "text");
  const current = currentRaw ? Number.parseInt(currentRaw, 10) : 0;
  const next = (Number.isFinite(current) && current > 0 ? current : 0) + 1;
  await kv.put(key, String(next));
}

/**
 * Publish due scheduled articles, purge edge cache, and flush buffered KV view counts to D1.
 */
export async function runScheduledTasks(
  env: Env,
): Promise<{ publishedCount: number; flushedViewArticles: number }> {
  const db = getDb(env.DB);
  const now = new Date();

  const dueArticles = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      publishedAt: articles.publishedAt,
      title: articles.title,
      excerpt: articles.excerpt,
      contentHtml: articles.contentHtml,
    })
    .from(articles)
    .where(
      and(
        eq(articles.status, "scheduled"),
        isNotNull(articles.scheduledAt),
        lte(articles.scheduledAt, now),
      ),
    );

  const publishedSlugs: string[] = [];
  for (const article of dueArticles) {
    await db
      .update(articles)
      .set({
        status: "published",
        publishedAt: article.publishedAt ?? now,
        updatedAt: now,
      })
      .where(
        and(eq(articles.id, article.id), eq(articles.status, "scheduled")),
      );
    await syncArticleFts(env.DB, {
      id: article.id,
      title: article.title,
      excerpt: article.excerpt,
      contentHtml: article.contentHtml,
      status: "published",
    });
    publishedSlugs.push(article.slug);
  }

  if (publishedSlugs.length > 0) {
    await purgeContentCache(env.CACHE_KV, { articleSlugs: publishedSlugs });
  }

  let flushedViewArticles = 0;
  let cursor: string | undefined;

  do {
    const listed = await env.CACHE_KV.list({
      prefix: VIEW_KEY_PREFIX,
      cursor,
    });

    for (const entry of listed.keys) {
      const idStr = entry.name.slice(VIEW_KEY_PREFIX.length);
      const articleId = Number.parseInt(idStr, 10);

      if (Number.isInteger(articleId) && articleId > 0) {
        const rawCount = await env.CACHE_KV.get(entry.name, "text");
        const delta = rawCount ? Number.parseInt(rawCount, 10) : 0;

        if (Number.isFinite(delta) && delta > 0) {
          await db
            .update(articles)
            .set({
              viewCount: sql`${articles.viewCount} + ${delta}`,
            })
            .where(eq(articles.id, articleId));
          flushedViewArticles += 1;
        }
      }

      await env.CACHE_KV.delete(entry.name);
    }

    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);

  return {
    publishedCount: publishedSlugs.length,
    flushedViewArticles,
  };
}
