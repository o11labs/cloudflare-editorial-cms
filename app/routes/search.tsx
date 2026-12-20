import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { loadPublicShellData } from "~/lib/public-data.server";
import { searchArticlesFts } from "~/services/articles.server";
import { MagazineShell } from "~/components/theme/MagazineShell";
import { SearchView } from "~/components/theme/SearchView";
import type { Route } from "./+types/search";

export function meta({ data }: Route.MetaArgs) {
  const siteTitle = data?.shell.settings.siteInfo.title ?? "Editorial CMS";
  const q = data?.query ?? "";
  return [
    {
      title: q ? `Search: ${q} | ${siteTitle}` : `Search | ${siteTitle}`,
    },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim();
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const limit = 12;
  const offset = (page - 1) * limit;

  const db = getDb(context.cloudflare.env.DB);
  const [shell, results] = await Promise.all([
    loadPublicShellData(db, request),
    query
      ? searchArticlesFts(db, context.cloudflare.env.DB, query, limit, offset)
      : Promise.resolve({ items: [], total: 0 }),
  ]);

  return {
    shell,
    query,
    items: results.items,
    total: results.total,
    page,
  };
}

export default function SearchRoute() {
  const { shell, query, items, total, page } = useLoaderData<typeof loader>();
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath="/search"
      searchQuery={query}
    >
      <SearchView
        query={query}
        items={items}
        total={total}
        page={page}
        pageSize={12}
        locale={shell.settings.siteInfo.locale}
      />
    </MagazineShell>
  );
}
