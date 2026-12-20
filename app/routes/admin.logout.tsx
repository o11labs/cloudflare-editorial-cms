import { redirect } from "react-router";
import { getDb } from "~/db/client";
import { destroySession } from "~/lib/auth.server";
import type { Route } from "./+types/admin.logout";

async function handleLogout(
  request: Request,
  env: Route.LoaderArgs["context"]["cloudflare"]["env"],
) {
  const db = getDb(env.DB);
  const { cookie } = await destroySession(db, request, env.SESSION_SECRET);
  return redirect("/admin/login", {
    headers: { "Set-Cookie": cookie },
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  return handleLogout(request, context.cloudflare.env);
}

export async function action({ request, context }: Route.ActionArgs) {
  return handleLogout(request, context.cloudflare.env);
}

export default function AdminLogoutPage() {
  return null;
}
