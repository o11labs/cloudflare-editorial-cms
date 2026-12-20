import { getDb } from "~/db/client";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import { escapeXml } from "~/lib/public-data.server";
import { listArticles } from "~/services/articles.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import type { Route } from "./+types/rss[.]xml";

export async function loader({ request, context }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;

  const xml = await withEdgeCache(kv, CACHE_KEYS.rss(), 300, async () => {
    const [rawSettings, latest] = await Promise.all([
      getSiteSettings(db),
      listArticles(db, { status: "published", limit: 50 }),
    ]);

    const settings = normalizeSiteSettings(rawSettings);
    const itemsXml = latest.items
      .map((item) => {
        const link = `${origin}/article/${item.slug}`;
        const pubDate = new Date(
          item.publishedAt ?? item.createdAt,
        ).toUTCString();
        return `<item>
  <title>${escapeXml(item.title)}</title>
  <link>${escapeXml(link)}</link>
  <guid isPermaLink="true">${escapeXml(link)}</guid>
  <pubDate>${escapeXml(pubDate)}</pubDate>
  <description>${escapeXml(item.excerpt ?? "")}</description>
</item>`;
      })
      .join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeXml(settings.siteInfo.title)}</title>
  <link>${escapeXml(origin)}</link>
  <description>${escapeXml(settings.siteInfo.tagline)}</description>
  <language>${escapeXml(settings.siteInfo.locale)}</language>
  <atom:link href="${escapeXml(`${origin}/rss.xml`)}" rel="self" type="application/rss+xml" />
${itemsXml}
</channel>
</rss>`;
  });

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
