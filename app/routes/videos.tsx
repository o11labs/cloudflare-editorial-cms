import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { loadPublicShellData } from "~/lib/public-data.server";
import { filterArticlesByEdition } from "~/lib/i18n";
import { listArticles } from "~/services/articles.server";
import { ArchiveGrid } from "~/components/theme/ArchiveGrid";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/videos";

const PAGE_SIZE = 12;

export function meta({ data }: Route.MetaArgs) {
  const siteTitle = data?.shell.settings.siteInfo.title ?? "Editorial CMS";
  return [{ title: `Videos | ${siteTitle}` }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const db = getDb(context.cloudflare.env.DB);

  const [shell, articlesRes] = await Promise.all([
    loadPublicShellData(db, request),
    listArticles(db, {
      status: "published",
      hasVideo: true,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
  ]);

  const filteredItems = filterArticlesByEdition(
    articlesRes.items,
    shell.settings.siteInfo.locale,
  );

  return {
    shell,
    items: filteredItems,
    total: filteredItems.length === articlesRes.items.length ? articlesRes.total : filteredItems.length,
    page,
  };
}

export default function VideosRoute() {
  const { shell, items, total, page } = useLoaderData<typeof loader>();
  const isArabic = shell.settings.siteInfo.locale.startsWith("ar");
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath="/videos"
    >
      <ArchiveGrid
        title={isArabic ? "التقارير المصورة" : "Video Reports"}
        description={
          isArabic
            ? "تغطيات مصورة ومقابلات مباشرة من غرفة الأخبار."
            : "Video dispatches, briefings, and documentary features."
        }
        badge={isArabic ? "فيديو" : "Video"}
        items={items}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        basePath="/videos"
        locale={shell.settings.siteInfo.locale}
      />
    </MagazineShell>
  );
}
