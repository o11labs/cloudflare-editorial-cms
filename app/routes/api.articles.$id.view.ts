import { recordArticleView } from "~/services/cron.server";
import type { Route } from "./+types/api.articles.$id.view";

export async function action({ request, params, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const articleId = Number.parseInt(params.id ?? "", 10);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return Response.json({ error: "Invalid article id" }, { status: 400 });
  }

  await recordArticleView(context.cloudflare.env.CACHE_KV, articleId);
  return Response.json({ ok: true }, { status: 200 });
}
