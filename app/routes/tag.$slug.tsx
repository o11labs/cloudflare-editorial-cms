import { eq } from "drizzle-orm";
import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { tags } from "~/db/schema";
import { loadPublicShellData } from "~/lib/public-data.server";
import { listArticles } from "~/services/articles.server";
import { ArchiveGrid } from "~/components/theme/ArchiveGrid";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/tag.$slug";

const PAGE_SIZE = 12;

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Tag Not Found" }];
  return [{ title: `#${data.tag.name} | ${data.shell.settings.siteInfo.title}` }];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug ?? "";
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const db = getDb(context.cloudflare.env.DB);

  const [tag] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
  if (!tag) {
    throw new Response("Tag not found", { status: 404 });
  }

  const [shell, articlesRes] = await Promise.all([
    loadPublicShellData(db, request),
    listArticles(db, {
      status: "published",
      tagSlug: slug,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
  ]);

  return {
    tag,
    shell,
    items: articlesRes.items,
    total: articlesRes.total,
    page,
  };
}

export default function TagArchiveRoute() {
  const { tag, shell, items, total, page } = useLoaderData<typeof loader>();
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/tag/${tag.slug}`}
    >
      <ArchiveGrid
        title={`#${tag.name}`}
        badge={
          shell.settings.siteInfo.locale.startsWith("ar") ? "وسم" : "Topic Tag"
        }
        items={items}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        basePath={`/tag/${tag.slug}`}
        locale={shell.settings.siteInfo.locale}
      />
    </MagazineShell>
  );
}
