import { eq, inArray } from "drizzle-orm";
import type { Database } from "~/db/client";
import { media, redirects, type Category, type MenuItem } from "~/db/schema";
import {
  getMenuByLocation,
  getSiteSettings,
  listCategories,
} from "~/services/taxonomy.server";
import {
  normalizeSiteSettings,
  type NormalizedSiteSettings,
} from "~/components/theme/ThemeTokens";
import { applyLocaleOverride } from "~/lib/i18n";

export interface PublicShellData {
  settings: NormalizedSiteSettings;
  categories: Category[];
  headerMenu: MenuItem[];
  footerMenu: MenuItem[];
  socialMenu: MenuItem[];
}

export async function resolveBrandingMediaUrls(
  db: Database,
  settings: NormalizedSiteSettings,
): Promise<NormalizedSiteSettings> {
  const ids = [
    settings.siteInfo.logoMediaId,
    settings.siteInfo.faviconMediaId,
  ].filter((id): id is number => id !== null && id > 0);

  if (ids.length === 0) {
    return settings;
  }

  try {
    const rows = await db
      .select({ id: media.id, r2Key: media.r2Key })
      .from(media)
      .where(inArray(media.id, Array.from(new Set(ids))));
    const byId = new Map(rows.map((r) => [r.id, `/media/${r.r2Key}`]));

    return {
      ...settings,
      siteInfo: {
        ...settings.siteInfo,
        logoUrl: settings.siteInfo.logoMediaId
          ? (byId.get(settings.siteInfo.logoMediaId) ?? null)
          : null,
        faviconUrl: settings.siteInfo.faviconMediaId
          ? (byId.get(settings.siteInfo.faviconMediaId) ?? null)
          : null,
      },
    };
  } catch {
    return settings;
  }
}

export async function loadPublicShellData(
  db: Database,
  request?: Request,
): Promise<PublicShellData> {
  try {
    const [rawSettings, allCategories, header, footer, social] =
      await Promise.all([
        getSiteSettings(db),
        listCategories(db),
        getMenuByLocation(db, "header"),
        getMenuByLocation(db, "footer"),
        getMenuByLocation(db, "social"),
      ]);

    const normalized = normalizeSiteSettings(rawSettings);
    const resolved = await resolveBrandingMediaUrls(db, normalized);
    const settings = applyLocaleOverride(resolved, request);

    return {
      settings,
      categories: allCategories,
      headerMenu: header?.items ?? [],
      footerMenu: footer?.items ?? [],
      socialMenu: social?.items ?? [],
    };
  } catch {
    return {
      settings: applyLocaleOverride(normalizeSiteSettings({}), request),
      categories: [],
      headerMenu: [],
      footerMenu: [],
      socialMenu: [],
    };
  }
}

export async function findRedirectForPath(
  db: Database,
  fromPath: string,
): Promise<{ toPath: string; statusCode: number } | null> {
  try {
    const [row] = await db
      .select({
        toPath: redirects.toPath,
        statusCode: redirects.statusCode,
      })
      .from(redirects)
      .where(eq(redirects.fromPath, fromPath))
      .limit(1);
    return row ?? null;
  } catch {
    return null;
  }
}

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
