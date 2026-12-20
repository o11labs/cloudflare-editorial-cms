import { redirect, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import { applyLocaleOverride } from "~/lib/i18n";
import {
  findRedirectForPath,
  loadPublicShellData,
} from "~/lib/public-data.server";
import { getPageBySlug } from "~/services/taxonomy.server";
import { MagazineShell } from "~/components/theme/MagazineShell";
import { PageView } from "~/components/theme/PageView";
import type { Route } from "./+types/page.$slug";

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Page Not Found" }];
  const { page, shell } = data;
  const title = page.seoTitle || page.title;
  const description = page.seoDescription || shell.settings.siteInfo.tagline;
  return [
    { title: `${title} | ${shell.settings.siteInfo.title}` },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
  ];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug ?? "";
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;

  const cached = await withEdgeCache(
    kv,
    CACHE_KEYS.page(slug),
    120,
    async () => {
      const page = await getPageBySlug(db, slug, false);
      if (!page) return null;
      const shell = await loadPublicShellData(db);
      return { page, shell };
    },
  );

  if (!cached) {
    const redirectRow =
      (await findRedirectForPath(db, `/page/${slug}`)) ??
      (await findRedirectForPath(db, slug));
    if (redirectRow) {
      throw redirect(redirectRow.toPath, redirectRow.statusCode || 301);
    }
    throw new Response("Page not found", { status: 404 });
  }

  return {
    ...cached,
    shell: {
      ...cached.shell,
      settings: applyLocaleOverride(cached.shell.settings, request),
    },
  };
}

export default function PageRoute() {
  const { page, shell } = useLoaderData<typeof loader>();
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/page/${page.slug}`}
    >
      <PageView page={page} settings={shell.settings} />
    </MagazineShell>
  );
}
