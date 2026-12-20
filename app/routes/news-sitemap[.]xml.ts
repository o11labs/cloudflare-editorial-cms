import { and, desc, eq, gte } from "drizzle-orm";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { articles } from "~/db/schema";
import { isArabicText } from "~/lib/i18n";
import { escapeXml } from "~/lib/public-data.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/news-sitemap[.]xml";

export async function loader({ request, context }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const db = getDb(context.cloudflare.env.DB);
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000);

  const [rawSettings, recentArticles] = await Promise.all([
    getSiteSettings(db),
    db
      .select({
        slug: articles.slug,
        title: articles.title,
        publishedAt: articles.publishedAt,
        createdAt: articles.createdAt,
      })
      .from(articles)
      .where(
        and(
          eq(articles.status, "published"),
          gte(articles.publishedAt, cutoff),
        ),
      )
      .orderBy(desc(articles.publishedAt))
      .limit(1000),
  ]);

  const settings = normalizeSiteSettings(rawSettings);
  const itemsXml = recentArticles
    .map((art) => {
      const pubDate = new Date(art.publishedAt ?? art.createdAt).toISOString();
      const lang = isArabicText(art.title) ? "ar" : "en";
      return `  <url>
    <loc>${escapeXml(`${origin}/article/${art.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>${escapeXml(settings.siteInfo.title)}</news:name>
        <news:language>${lang}</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(pubDate)}</news:publication_date>
      <news:title>${escapeXml(art.title)}</news:title>
    </news:news>
  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${itemsXml}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
