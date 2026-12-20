import { desc, eq } from "drizzle-orm";
import { getDb } from "~/db/client";
import { articles, categories, pages } from "~/db/schema";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import { escapeXml } from "~/lib/public-data.server";
import type { Route } from "./+types/sitemap[.]xml";

export async function loader({ request, context }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;

  const xml = await withEdgeCache(
    kv,
    CACHE_KEYS.sitemap(),
    300,
    async () => {
      const [publishedArticles, publishedPages, allCategories] =
        await Promise.all([
          db
            .select({ slug: articles.slug, updatedAt: articles.updatedAt })
            .from(articles)
            .where(eq(articles.status, "published"))
            .orderBy(desc(articles.publishedAt))
            .limit(1000),
          db
            .select({ slug: pages.slug, updatedAt: pages.updatedAt })
            .from(pages)
            .where(eq(pages.status, "published")),
          db.select({ slug: categories.slug }).from(categories),
        ]);

      const urls: string[] = [
        `<url><loc>${escapeXml(origin)}/</loc><changefreq>hourly</changefreq><priority>1.0</priority></url>`,
      ];

      for (const art of publishedArticles) {
        const lastmod = new Date(art.updatedAt).toISOString();
        urls.push(
          `<url><loc>${escapeXml(`${origin}/article/${art.slug}`)}</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`,
        );
      }

      for (const pg of publishedPages) {
        const lastmod = new Date(pg.updatedAt).toISOString();
        urls.push(
          `<url><loc>${escapeXml(`${origin}/page/${pg.slug}`)}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`,
        );
      }

      for (const cat of allCategories) {
        urls.push(
          `<url><loc>${escapeXml(`${origin}/category/${cat.slug}`)}</loc><changefreq>daily</changefreq><priority>0.7</priority></url>`,
        );
      }

      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
    },
  );

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
