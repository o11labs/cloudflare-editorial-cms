import { eq } from "drizzle-orm";
import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { categories } from "~/db/schema";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import {
  applyLocaleOverride,
  filterArticlesByEdition,
  localizeCategoryName,
} from "~/lib/i18n";
import { loadPublicShellData } from "~/lib/public-data.server";
import { listArticles } from "~/services/articles.server";
import { ArchiveGrid } from "~/components/theme/ArchiveGrid";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/category.$slug";

const PAGE_SIZE = 12;

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Category Not Found" }];
  return [
    { title: `${data.category.name} | ${data.shell.settings.siteInfo.title}` },
    ...(data.category.description
      ? [{ name: "description", content: data.category.description }]
      : []),
  ];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug ?? "";
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;

  const cacheKey = `${CACHE_KEYS.category(slug)}:${page}`;
  const data = await withEdgeCache(kv, cacheKey, 120, async () => {
    const [category] = await db
      .select()
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);

    if (!category) return null;

    const [shell, articlesRes] = await Promise.all([
      loadPublicShellData(db),
      listArticles(db, {
        status: "published",
        categorySlug: slug,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      }),
    ]);

    return {
      category,
      shell,
      items: articlesRes.items,
      total: articlesRes.total,
      page,
    };
  });

  if (!data) {
    throw new Response("Category not found", { status: 404 });
  }

  const baseSettings = applyLocaleOverride(data.shell.settings, request);
  const isArabicSection = slug === "arabic";
  const settings = isArabicSection
    ? {
        ...baseSettings,
        siteInfo: {
          ...baseSettings.siteInfo,
          locale: "ar",
          direction: "rtl" as const,
        },
      }
    : baseSettings;
  const filteredItems = filterArticlesByEdition(
    data.items,
    isArabicSection ? "ar" : settings.siteInfo.locale,
  );

  return {
    ...data,
    shell: {
      ...data.shell,
      settings,
    },
    items: filteredItems,
    total: filteredItems.length === data.items.length ? data.total : filteredItems.length,
  };
}

export default function CategoryArchiveRoute() {
  const { category, shell, items, total, page } =
    useLoaderData<typeof loader>();
  const localizedTitle = localizeCategoryName(
    category.name,
    shell.settings.siteInfo.locale,
    category.slug,
  );
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/category/${category.slug}`}
      activeCategorySlug={category.slug}
    >
      <div dir={category.slug === "arabic" ? "rtl" : undefined}>
        <ArchiveGrid
          title={localizedTitle}
          description={category.description}
          badge={
            shell.settings.siteInfo.locale.startsWith("ar")
              ? "القسم"
              : "Section"
          }
          items={items}
          total={total}
          page={page}
          pageSize={PAGE_SIZE}
          basePath={`/category/${category.slug}`}
          locale={shell.settings.siteInfo.locale}
        />
      </div>
    </MagazineShell>
  );
}
