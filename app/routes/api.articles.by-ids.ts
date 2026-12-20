import { inArray, and, eq } from "drizzle-orm";
import { getDb } from "~/db/client";
import { articles } from "~/db/schema";
import { listArticles } from "~/services/articles.server";
import type { Route } from "./+types/api.articles.by-ids";

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("ids") ?? "";
  const ids = raw
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);

  if (ids.length === 0) {
    return Response.json({ items: [] });
  }

  const db = getDb(context.cloudflare.env.DB);
  const all = await listArticles(db, { status: "published", limit: 100 });
  const idSet = new Set(ids);
  const items = all.items.filter((a) => idSet.has(a.id));

  // Suppress unused import warnings if drizzle helpers are kept for future direct query.
  void inArray;
  void and;
  void eq;
  void articles;

  return Response.json({ items });
}
