import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { getSessionUser, verifyTurnstile } from "~/lib/auth.server";
import {
  createComment,
  listArticleComments,
  upvoteComment,
} from "~/services/comments.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/api.comments";

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const articleId = Number.parseInt(url.searchParams.get("articleId") ?? "", 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return Response.json({ error: "articleId is required" }, { status: 400 });
  }

  const env = context.cloudflare.env;
  const data = await listArticleComments(getDb(env.DB), env.DB, articleId);
  return Response.json(data);
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method.toUpperCase() !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const env = context.cloudflare.env;
  const db = getDb(env.DB);
  const staffUser = await getSessionUser(request, env);

  let raw: Record<string, unknown> = {};
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      raw = (await request.json()) as Record<string, unknown>;
    } catch {
      return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
    }
  } else {
    const fd = await request.formData();
    raw = {
      intent: fd.get("intent"),
      commentId: fd.get("commentId"),
      delta: fd.get("delta"),
      articleId: fd.get("articleId"),
      parentId: fd.get("parentId"),
      authorName: fd.get("authorName"),
      authorEmail: fd.get("authorEmail"),
      content: fd.get("content"),
      website: fd.get("website"),
      turnstileToken: fd.get("cf-turnstile-response") ?? fd.get("turnstileToken"),
    };
  }

  // Upvote intent (no Turnstile needed)
  if (raw.intent === "upvote") {
    const commentId = Number.parseInt(String(raw.commentId ?? ""), 10);
    if (!Number.isInteger(commentId) || commentId <= 0) {
      return Response.json({ error: "Valid commentId is required." }, { status: 400 });
    }
    const delta: 1 | -1 = Number(raw.delta) === -1 ? -1 : 1;
    const res = await upvoteComment(db, env.DB, commentId, delta);
    if (!res.ok) {
      return Response.json({ error: res.error }, { status: res.status });
    }
    return Response.json(res);
  }

  // Honeypot anti-spam check: silently accept bot submissions without persisting
  if (typeof raw.website === "string" && raw.website.trim().length > 0) {
    return Response.json({ ok: true, filtered: true }, { status: 201 });
  }

  const turnstileToken =
    typeof raw.turnstileToken === "string" ? raw.turnstileToken : null;
  const turnstileOk = await verifyTurnstile(
    turnstileToken,
    env.TURNSTILE_SECRET_KEY,
    request.headers.get("CF-Connecting-IP"),
  );
  if (!turnstileOk) {
    return Response.json(
      { error: "Anti-bot verification failed. Please try again." },
      { status: 403 },
    );
  }

  const articleId = Number.parseInt(String(raw.articleId ?? ""), 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return Response.json({ error: "Valid articleId is required." }, { status: 400 });
  }

  const parentIdRaw = raw.parentId;
  const parentId =
    parentIdRaw === null || parentIdRaw === undefined || parentIdRaw === ""
      ? null
      : Number.parseInt(String(parentIdRaw), 10);

  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    return Response.json({ error: "Invalid parentId." }, { status: 400 });
  }

  const rawSettings = await getSiteSettings(db);
  const settings = normalizeSiteSettings(rawSettings);
  if (!settings.features.enableComments) {
    return Response.json(
      { error: "Comments are currently disabled for this publication." },
      { status: 403 },
    );
  }

  const requiresModeration =
    settings.features.commentsModerationMode === "manual" && !staffUser;

  const result = await createComment(db, env.DB, {
    articleId,
    parentId,
    authorName: String(raw.authorName ?? staffUser?.name ?? ""),
    authorEmail: String(raw.authorEmail ?? staffUser?.email ?? ""),
    userId: staffUser?.id ?? null,
    content: String(raw.content ?? ""),
    status: requiresModeration ? "pending" : "approved",
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  return Response.json(
    {
      comment: result.comment,
      pendingModeration: requiresModeration,
    },
    { status: 201 },
  );
}
