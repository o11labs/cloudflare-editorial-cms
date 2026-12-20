import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/ads[.]txt";

export async function loader({ context }: Route.LoaderArgs) {
  let body = "# No AdSense publisher configured\n";
  try {
    const db = getDb(context.cloudflare.env.DB);
    const rawSettings = await getSiteSettings(db);
    if (
      typeof rawSettings.adsTxt === "string" &&
      rawSettings.adsTxt.trim().length > 0
    ) {
      body = `${rawSettings.adsTxt.trimEnd()}\n`;
    } else {
      const settings = normalizeSiteSettings(rawSettings);
      const clientId = settings.monetization.adsenseClientId.trim();
      if (clientId) {
        const pubId = clientId.replace(/^ca-/, "");
        body = `google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`;
      }
    }
  } catch {
    // Fallback when unmigrated
  }

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
