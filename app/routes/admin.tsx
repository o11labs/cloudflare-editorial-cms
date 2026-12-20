import {
  Outlet,
  redirect,
  useActionData,
  useLoaderData,
  useLocation,
} from "react-router";
import { AdminLayout } from "~/components/admin/AdminLayout";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import {
  getSessionUser,
  hasAnyUsers,
  requireAuth,
} from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin";

export async function loader({ request, context }: Route.LoaderArgs) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/admin/login" || pathname === "/admin/setup") {
    return {
      user: null,
      siteTitle: "Editorial Studio",
      isPublicAdminAuth: true,
    };
  }

  const env = context.cloudflare.env;
  const db = getDb(env.DB);

  if (!(await hasAnyUsers(db))) {
    return redirect("/admin/setup");
  }

  const user = await getSessionUser(request, env);
  if (!user) {
    return redirect("/admin/login");
  }

  const rawSettings = await getSiteSettings(db);
  const settings = normalizeSiteSettings(rawSettings);

  return {
    user,
    siteTitle: settings.siteInfo.title,
    isPublicAdminAuth: false,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor", "author"]);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  if (intent === "purge_cache") {
    await purgeContentCache(env.CACHE_KV);
    return { cachePurged: true };
  }

  return { cachePurged: false };
}

export default function AdminShellRoute() {
  const { user, siteTitle, isPublicAdminAuth } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const location = useLocation();

  if (isPublicAdminAuth || !user) {
    return <Outlet />;
  }

  return (
    <AdminLayout
      user={user}
      siteTitle={siteTitle}
      currentPath={location.pathname}
      cachePurged={Boolean(actionData?.cachePurged)}
    >
      <Outlet />
    </AdminLayout>
  );
}
