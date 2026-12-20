import { eq } from "drizzle-orm";
import { useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { users } from "~/db/schema";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import { applyLocaleOverride } from "~/lib/i18n";
import { loadPublicShellData } from "~/lib/public-data.server";
import { listArticles, type ArticleSummary } from "~/services/articles.server";
import { listHomepageBlocks } from "~/services/taxonomy.server";
import {
  HomepageRenderer,
  type HomepageDataPayload,
} from "~/components/theme/HomepageRenderer";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/_index";

export function meta({ data }: Route.MetaArgs) {
  const title = data?.shell.settings.siteInfo.title ?? "EdgePress";
  const description =
    data?.shell.settings.siteInfo.tagline ??
    "Dynamic bilingual magazine platform powered by Cloudflare Workers.";

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;

  try {
    const cached = await withEdgeCache(kv, CACHE_KEYS.home(), 120, async () => {
      const shell = await loadPublicShellData(db);
      const blocks = await listHomepageBlocks(db, true);

      let latestLimit = 20;
      for (const block of blocks) {
        if (block.type !== "latest_stream") continue;
        try {
          const cfg = JSON.parse(block.configJson) as { limit?: number | string };
          const parsedLimit =
            typeof cfg.limit === "number"
              ? cfg.limit
              : typeof cfg.limit === "string"
                ? Number.parseInt(cfg.limit, 10)
                : NaN;
          if (Number.isFinite(parsedLimit) && parsedLimit > latestLimit) {
            latestLimit = Math.min(Math.floor(parsedLimit), 50);
          }
        } catch {
          // Ignore malformed block config.
        }
      }

      const [breakingRes, featuredRes, latestRes, videoRes, authorRows] =
        await Promise.all([
          listArticles(db, { status: "published", isBreaking: true, limit: 8 }),
          listArticles(db, { status: "published", isFeatured: true, limit: 8 }),
          listArticles(db, { status: "published", limit: latestLimit }),
          listArticles(db, { status: "published", hasVideo: true, limit: 8 }),
          db
            .select({
              id: users.id,
              name: users.name,
              slug: users.slug,
              bio: users.bio,
              role: users.role,
            })
            .from(users)
            .where(eq(users.isActive, true))
            .limit(8),
        ]);

      const categoryArticles: Record<string, ArticleSummary[]> = {};
      for (const block of blocks) {
        if (block.type !== "category_grid") continue;
        try {
          const cfg = JSON.parse(block.configJson) as {
            categorySlug?: string;
            limit?: number;
          };
          if (cfg.categorySlug && !categoryArticles[cfg.categorySlug]) {
            const catRes = await listArticles(db, {
              status: "published",
              categorySlug: cfg.categorySlug,
              limit: Math.max((cfg.limit ?? 4) * 2, 8),
            });
            categoryArticles[cfg.categorySlug] = catRes.items;
          }
        } catch {
          // Ignore malformed block config.
        }
      }

      const homepage: HomepageDataPayload = {
        blocks,
        breakingArticles: breakingRes.items,
        featuredArticles: featuredRes.items,
        latestArticles: latestRes.items,
        videoArticles: videoRes.items,
        categoryArticles,
        authors: authorRows,
      };

      return { shell, homepage };
    });

    return {
      shell: {
        ...cached.shell,
        settings: applyLocaleOverride(cached.shell.settings, request),
      },
      homepage: cached.homepage,
    };
  } catch {
    const shell = await loadPublicShellData(db, request);
    return {
      shell,
      homepage: {
        blocks: [],
        breakingArticles: [],
        featuredArticles: [],
        latestArticles: [],
        videoArticles: [],
        categoryArticles: {},
      } satisfies HomepageDataPayload,
    };
  }
}

export default function Index() {
  const { shell, homepage } = useLoaderData<typeof loader>();
  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath="/"
    >
      <HomepageRenderer
        data={homepage}
        settings={shell.settings}
        categories={shell.categories}
      />
    </MagazineShell>
  );
}
