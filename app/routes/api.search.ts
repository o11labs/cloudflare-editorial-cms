import { resolveArticleCoverUrl } from "~/components/theme/HomepageRenderer";
import { getDb } from "~/db/client";
import {
  filterArticlesByEdition,
  isArabicText,
  localizeCategoryName,
  parseLocaleOverride,
} from "~/lib/i18n";
import {
  listArticles,
  searchArticlesFts,
  type ArticleSummary,
} from "~/services/articles.server";
import type { Route } from "./+types/api.search";

export interface SearchApiItem {
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  coverUrl: string;
  categoryName: string | null;
  categorySlug: string | null;
  readingTimeMin: number;
}

function toSearchItem(item: ArticleSummary, locale: string): SearchApiItem {
  return {
    id: item.id,
    title: item.title,
    slug: item.slug,
    excerpt: item.excerpt ?? item.subtitle ?? "",
    coverUrl: resolveArticleCoverUrl(item),
    categoryName: item.primaryCategory
      ? localizeCategoryName(
          item.primaryCategory.name,
          locale,
          item.primaryCategory.slug,
        )
      : null,
    categorySlug: item.primaryCategory?.slug ?? null,
    readingTimeMin: item.readingTimeMin,
  };
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const locale =
    url.searchParams.get("locale")?.trim() ||
    parseLocaleOverride(request) ||
    "en";
  const isArabic = locale.startsWith("ar");
  const db = getDb(context.cloudflare.env.DB);

  if (q.length > 0) {
    const res = await searchArticlesFts(db, context.cloudflare.env.DB, q, 12, 0);
    const sorted = [...res.items]
      .sort((a, b) => {
        const aMatch = isArabicText(a.title) === isArabic ? 1 : 0;
        const bMatch = isArabicText(b.title) === isArabic ? 1 : 0;
        return bMatch - aMatch;
      })
      .slice(0, 8);

    return Response.json({
      mode: "search" as const,
      query: q,
      items: sorted.map((a) => toSearchItem(a, locale)),
    });
  }

  const res = await listArticles(db, {
    status: "published",
    limit: 16,
    offset: 0,
  });
  const editionItems = filterArticlesByEdition(res.items, locale);
  const trending = [...editionItems]
    .sort((a, b) => {
      const featDiff = Number(b.isFeatured) - Number(a.isFeatured);
      if (featDiff !== 0) return featDiff;
      return b.viewCount - a.viewCount;
    })
    .slice(0, 6);

  return Response.json({
    mode: "trending" as const,
    query: "",
    items: trending.map((a) => toSearchItem(a, locale)),
  });
}
