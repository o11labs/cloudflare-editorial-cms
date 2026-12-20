import { requireAuth } from "~/lib/auth.server";
import type { Route } from "./+types/api.live-updates";

export interface LiveBlogUpdate {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  authorName: string;
  createdAt: string;
}

export interface LiveBlogPayload {
  enabled: boolean;
  updates: LiveBlogUpdate[];
}

function kvKey(articleId: number): string {
  return `liveblog:article:${articleId}`;
}

export async function readLiveBlog(
  kv: KVNamespace,
  articleId: number,
): Promise<LiveBlogPayload> {
  const raw = await kv.get(kvKey(articleId));
  if (!raw) return { enabled: false, updates: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<LiveBlogPayload>;
    const updates = Array.isArray(parsed.updates) ? parsed.updates : [];
    return {
      enabled: Boolean(parsed.enabled),
      updates: [...updates].sort((a, b) => {
        if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    };
  } catch {
    return { enabled: false, updates: [] };
  }
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const articleId = Number.parseInt(url.searchParams.get("articleId") ?? "", 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return Response.json({ error: "articleId is required" }, { status: 400 });
  }
  const data = await readLiveBlog(context.cloudflare.env.CACHE_KV, articleId);
  return Response.json({ articleId, ...data });
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method.toUpperCase() !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const articleId = Number.parseInt(String(body.articleId ?? ""), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return Response.json({ error: "Valid articleId is required" }, { status: 400 });
  }

  const intent = String(body.intent ?? "");
  const current = await readLiveBlog(env.CACHE_KV, articleId);

  if (intent === "toggle") {
    const next: LiveBlogPayload = {
      enabled: Boolean(body.enabled),
      updates: current.updates,
    };
    await env.CACHE_KV.put(kvKey(articleId), JSON.stringify(next));
    return Response.json({ ok: true, articleId, ...next });
  }

  if (intent === "add") {
    const title = String(body.title ?? "").trim();
    const updateBody = String(body.body ?? "").trim();
    const pinned = Boolean(body.pinned);
    if (!title && !updateBody) {
      return Response.json(
        { error: "Update headline or body is required." },
        { status: 400 },
      );
    }

    const entry: LiveBlogUpdate = {
      id: crypto.randomUUID(),
      title,
      body: updateBody,
      pinned,
      authorName: user.name,
      createdAt: new Date().toISOString(),
    };
    const next: LiveBlogPayload = {
      enabled: true,
      updates: [entry, ...current.updates].slice(0, 100),
    };
    await env.CACHE_KV.put(kvKey(articleId), JSON.stringify(next));
    return Response.json({ ok: true, articleId, ...(await readLiveBlog(env.CACHE_KV, articleId)) }, { status: 201 });
  }

  if (intent === "pin") {
    const updateId = String(body.updateId ?? "");
    const next: LiveBlogPayload = {
      enabled: current.enabled,
      updates: current.updates.map((u) =>
        u.id === updateId ? { ...u, pinned: !u.pinned } : u,
      ),
    };
    await env.CACHE_KV.put(kvKey(articleId), JSON.stringify(next));
    return Response.json({ ok: true, articleId, ...(await readLiveBlog(env.CACHE_KV, articleId)) });
  }

  if (intent === "delete") {
    const updateId = String(body.updateId ?? "");
    const next: LiveBlogPayload = {
      enabled: current.enabled,
      updates: current.updates.filter((u) => u.id !== updateId),
    };
    await env.CACHE_KV.put(kvKey(articleId), JSON.stringify(next));
    return Response.json({ ok: true, articleId, ...(await readLiveBlog(env.CACHE_KV, articleId)) });
  }

  return Response.json({ error: "Unknown intent" }, { status: 400 });
}
