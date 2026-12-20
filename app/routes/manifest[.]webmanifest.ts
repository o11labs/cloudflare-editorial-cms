import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { resolveBrandingMediaUrls } from "~/lib/public-data.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/manifest[.]webmanifest";

export async function loader({ context }: Route.LoaderArgs) {
  const db = getDb(context.cloudflare.env.DB);
  const raw = await getSiteSettings(db);
  const settings = await resolveBrandingMediaUrls(db, normalizeSiteSettings(raw));

  const manifest = {
    name: settings.siteInfo.title,
    short_name: settings.siteInfo.title.slice(0, 24),
    description: settings.siteInfo.tagline,
    start_url: "/",
    display: "standalone",
    background_color: settings.theme.backgroundColor || "#f8fafc",
    theme_color: settings.theme.primaryColor || "#2563eb",
    lang: settings.siteInfo.locale,
    dir: settings.siteInfo.direction,
    icons: settings.siteInfo.faviconUrl
      ? [
          {
            src: settings.siteInfo.faviconUrl,
            sizes: "192x192",
            type: "image/png",
          },
        ]
      : [],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
