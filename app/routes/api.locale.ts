import type { Route } from "./+types/api.locale";

function buildLocaleRedirect(request: Request, localeParam: string | null, redirectToParam: string | null): Response {
  const locale = localeParam?.trim().toLowerCase() === "ar" ? "ar" : "en";
  let redirectTo = redirectToParam?.trim() || "/";
  if (!redirectTo.startsWith("/") || redirectTo.startsWith("//")) {
    redirectTo = "/";
  }

  // Fallback to Referer pathname if redirectTo wasn't specified
  if (!redirectToParam) {
    const referer = request.headers.get("Referer");
    if (referer) {
      try {
        const refUrl = new URL(referer);
        const reqUrl = new URL(request.url);
        if (refUrl.origin === reqUrl.origin) {
          redirectTo = `${refUrl.pathname}${refUrl.search}`;
        }
      } catch {
        // Keep "/"
      }
    }
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: redirectTo,
      "Set-Cookie": `cms_lang=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`,
    },
  });
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  return buildLocaleRedirect(
    request,
    url.searchParams.get("locale") ?? url.searchParams.get("lang"),
    url.searchParams.get("redirectTo"),
  );
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  return buildLocaleRedirect(
    request,
    String(formData.get("locale") ?? formData.get("lang") ?? ""),
    String(formData.get("redirectTo") ?? "/"),
  );
}
