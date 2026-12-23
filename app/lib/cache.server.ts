export const CACHE_KEYS = {
  home: () => "cache:home",
  article: (slug: string) => `cache:article:${slug}`,
  category: (slug: string) => `cache:category:${slug}`,
  page: (slug: string) => `cache:page:${slug}`,
  sitemap: () => "cache:sitemap.xml",
  rss: () => "cache:rss.xml",
} as const;

export interface PurgeContentSlugs {
  articleSlugs?: string[];
  categorySlugs?: string[];
  pageSlugs?: string[];
}

const MIN_KV_TTL_SECONDS = 60;

async function deleteByPrefix(kv: KVNamespace, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await kv.list({ prefix, cursor });
    if (listed.keys.length > 0) {
      await Promise.all(listed.keys.map((entry) => kv.delete(entry.name)));
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
}

/**
 * Read-through edge cache backed by Cloudflare KV.
 */
export async function withEdgeCache<T>(
  kv: KVNamespace,
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const cachedRaw = await kv.get(key, "text");
  if (cachedRaw !== null) {
    try {
      return JSON.parse(cachedRaw) as T;
    } catch {
      // Fall through to recompute on corrupted cache entry.
    }
  }

  const fresh = await fetcher();
  const expirationTtl = Math.max(MIN_KV_TTL_SECONDS, Math.floor(ttlSeconds));
  await kv.put(key, JSON.stringify(fresh), { expirationTtl });
  return fresh;
}

/**
 * Purge cached home, sitemap, RSS, category/archive, and any explicitly listed slug keys.
 */
export async function purgeContentCache(
  kv: KVNamespace,
  slugs?: PurgeContentSlugs,
): Promise<void> {
  const directKeys = new Set<string>([
    CACHE_KEYS.home(),
    CACHE_KEYS.sitemap(),
    CACHE_KEYS.rss(),
  ]);

  for (const slug of slugs?.articleSlugs ?? []) {
    if (slug) {
      directKeys.add(CACHE_KEYS.article(slug));
    }
  }

  for (const slug of slugs?.categorySlugs ?? []) {
    if (slug) {
      directKeys.add(CACHE_KEYS.category(slug));
    }
  }

  for (const slug of slugs?.pageSlugs ?? []) {
    if (slug) {
      directKeys.add(CACHE_KEYS.page(slug));
    }
  }

  const purgeAllContent = !slugs;

  await Promise.all([
    ...Array.from(directKeys).map((key) => kv.delete(key)),
    deleteByPrefix(kv, "cache:home:"),
    deleteByPrefix(kv, "cache:category:"),
    deleteByPrefix(kv, "cache:archive:"),
    ...(purgeAllContent
      ? [
          deleteByPrefix(kv, "cache:article:"),
          deleteByPrefix(kv, "cache:page:"),
        ]
      : []),
  ]);
}
