import { getDb } from "~/db/client";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/robots[.]txt";

export async function loader({ request, context }: Route.LoaderArgs) {
  const origin = new URL(request.url).origin;
  let customRobots = "";

  try {
    const db = getDb(context.cloudflare.env.DB);
    const rawSettings = await getSiteSettings(db);
    if (
      typeof rawSettings.robotsTxt === "string" &&
      rawSettings.robotsTxt.trim().length > 0
    ) {
      customRobots = `${rawSettings.robotsTxt.trimEnd()}\n`;
    }
  } catch {
    // Fallback when unmigrated
  }

  const body =
    customRobots ||
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /admin/",
      "Disallow: /api/",
      `Sitemap: ${origin}/sitemap.xml`,
      "",
    ].join("\n");

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
