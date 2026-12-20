import { eq } from "drizzle-orm";
import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { users } from "~/db/schema";
import { loadPublicShellData } from "~/lib/public-data.server";
import { listArticles } from "~/services/articles.server";
import { ArchiveGrid } from "~/components/theme/ArchiveGrid";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/author.$slug";

const PAGE_SIZE = 12;

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Author Not Found" }];
  return [
    { title: `${data.author.name} | ${data.shell.settings.siteInfo.title}` },
    ...(data.author.bio
      ? [{ name: "description", content: data.author.bio }]
      : []),
  ];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug ?? "";
  const url = new URL(request.url);
  const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
  const db = getDb(context.cloudflare.env.DB);

  const [author] = await db
    .select({
      id: users.id,
      name: users.name,
      slug: users.slug,
      bio: users.bio,
    })
    .from(users)
    .where(eq(users.slug, slug))
    .limit(1);

  if (!author) {
    throw new Response("Author not found", { status: 404 });
  }

  const [shell, articlesRes] = await Promise.all([
    loadPublicShellData(db, request),
    listArticles(db, {
      status: "published",
      authorId: author.id,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
  ]);

  return {
    author,
    shell,
    items: articlesRes.items,
    total: articlesRes.total,
    page,
  };
}

export default function AuthorArchiveRoute() {
  const { author, shell, items, total, page } = useLoaderData<typeof loader>();
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/author/${author.slug}`}
    >
      <ArchiveGrid
        title={author.name}
        description={author.bio}
        badge={
          shell.settings.siteInfo.locale.startsWith("ar") ? "الكاتب" : "Author"
        }
        items={items}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        basePath={`/author/${author.slug}`}
        locale={shell.settings.siteInfo.locale}
      />
    </MagazineShell>
  );
}
