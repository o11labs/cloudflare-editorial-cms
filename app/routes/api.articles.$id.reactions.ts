import { eq } from "drizzle-orm";
import { getDb } from "~/db/client";
import { articles } from "~/db/schema";
import type { Route } from "./+types/api.articles.$id.reactions";

export const REACTION_TYPES = [
  "insightful",
  "important",
  "wellReported",
] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export interface ReactionCounts {
  insightful: number;
  important: number;
  wellReported: number;
}

const DEFAULT_COUNTS: ReactionCounts = {
  insightful: 0,
  important: 0,
  wellReported: 0,
};

function parseArticleId(raw: string | undefined): number | null {
  const id = Number.parseInt(raw ?? "", 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function readReactionCounts(
  kv: KVNamespace,
  articleId: number,
): Promise<ReactionCounts> {
  const raw = await kv.get(`reactions:article:${articleId}`);
  if (!raw) return { ...DEFAULT_COUNTS };
  try {
    const parsed = JSON.parse(raw) as Partial<ReactionCounts>;
    return {
      insightful: Math.max(0, Number(parsed.insightful ?? 0) || 0),
      important: Math.max(0, Number(parsed.important ?? 0) || 0),
      wellReported: Math.max(0, Number(parsed.wellReported ?? 0) || 0),
    };
  } catch {
    return { ...DEFAULT_COUNTS };
  }
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const id = parseArticleId(params.id);
  if (!id) {
    return Response.json({ error: "Invalid article ID" }, { status: 400 });
  }

  const counts = await readReactionCounts(context.cloudflare.env.CACHE_KV, id);
  return Response.json({ articleId: id, counts });
}

export async function action({ request, params, context }: Route.ActionArgs) {
  if (request.method.toUpperCase() !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const id = parseArticleId(params.id);
  if (!id) {
    return Response.json({ error: "Invalid article ID" }, { status: 400 });
  }

  let body: { type?: unknown; delta?: unknown } = {};
  try {
    body = (await request.json()) as { type?: unknown; delta?: unknown };
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const rawType = typeof body.type === "string" ? body.type : "";
  if (!(REACTION_TYPES as readonly string[]).includes(rawType)) {
    return Response.json({ error: "Invalid reaction type" }, { status: 400 });
  }

  const type = rawType as ReactionType;
  const step = Number(body.delta) === -1 ? -1 : 1;

  const env = context.cloudflare.env;
  const db = getDb(env.DB);
  const [article] = await db
    .select({ id: articles.id, status: articles.status })
    .from(articles)
    .where(eq(articles.id, id))
    .limit(1);

  if (!article || article.status !== "published") {
    return Response.json({ error: "Article not found" }, { status: 404 });
  }

  const counts = await readReactionCounts(env.CACHE_KV, id);
  counts[type] = Math.max(0, (counts[type] ?? 0) + step);
  await env.CACHE_KV.put(`reactions:article:${id}`, JSON.stringify(counts));

  return Response.json({ ok: true, articleId: id, counts });
}
