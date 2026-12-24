import { useEffect } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteError,
  useRouteLoaderData,
} from "react-router";
import { getDb } from "~/db/client";
import { getSessionUser } from "~/lib/auth.server";
import { applyLocaleOverride } from "~/lib/i18n";
import { resolveBrandingMediaUrls } from "~/lib/public-data.server";
import { getSiteSettings } from "~/services/taxonomy.server";
import {
  isSafeCssColor,
  normalizeSiteSettings,
  ThemeProvider,
  type ThemePreset,
} from "~/components/theme/ThemeTokens";
import type { Route } from "./+types/root";
import stylesheet from "./app.css?url";

export const links: Route.LinksFunction = () => [
  ...(stylesheet ? [{ rel: "stylesheet", href: stylesheet }] : []),
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap",
  },
];

export async function loader({ request, context }: Route.LoaderArgs) {
  const pathname = new URL(request.url).pathname;
  const isPrivilegedPath =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/preview/");

  try {
    const db = getDb(context.cloudflare.env.DB);
    const rawSettings = await getSiteSettings(db);
    const resolved = await resolveBrandingMediaUrls(
      db,
      normalizeSiteSettings(rawSettings),
    );
    const isArabicCategory = pathname === "/category/arabic";
    const normalized = isArabicCategory
      ? {
          ...resolved,
          siteInfo: {
            ...resolved.siteInfo,
            locale: "ar",
            direction: "rtl" as const,
          },
        }
      : applyLocaleOverride(resolved, request);

    let maintenanceActive = false;
    if (normalized.maintenance.enabled && !isPrivilegedPath) {
      const staffUser = await getSessionUser(request, context.cloudflare.env);
      maintenanceActive = !staffUser;
    }

    return {
      locale: normalized.siteInfo.locale,
      direction: normalized.siteInfo.direction,
      siteTitle: normalized.siteInfo.title,
      preset: normalized.theme.preset,
      activeTheme: normalized.theme.activeTheme,
      primaryColor: normalized.theme.primaryColor,
      accentColor: normalized.theme.accentColor,
      customCss: normalized.theme.customCss,
      faviconUrl: normalized.siteInfo.faviconUrl,
      googleSiteVerification: normalized.analytics.googleSiteVerification,
      cloudflareWebAnalyticsToken:
        normalized.analytics.cloudflareWebAnalyticsToken,
      maintenanceActive,
      maintenanceMessage: normalized.maintenance.message,
    };
  } catch {
    const fallback = applyLocaleOverride(normalizeSiteSettings({}), request);
    return {
      locale: fallback.siteInfo.locale,
      direction: fallback.siteInfo.direction,
      siteTitle: fallback.siteInfo.title,
      preset: "modern-magazine" as ThemePreset,
      activeTheme: "modern-magazine",
      primaryColor: "#2563eb",
      accentColor: "#e11d48",
      customCss: "",
      faviconUrl: null as string | null,
      googleSiteVerification: "",
      cloudflareWebAnalyticsToken: "",
      maintenanceActive: false,
      maintenanceMessage: "",
    };
  }
}

export function Layout({ children }: { children: React.ReactNode }) {
  const rootData = useRouteLoaderData<typeof loader>("root");
  const locale = rootData?.locale ?? "en";
  const direction = rootData?.direction ?? "ltr";
  const preset = rootData?.preset ?? rootData?.activeTheme ?? "modern-magazine";
  const primaryColor = isSafeCssColor(rootData?.primaryColor)
    ? rootData.primaryColor
    : undefined;
  const accentColor = isSafeCssColor(rootData?.accentColor)
    ? rootData.accentColor
    : undefined;
  const customCss = (rootData?.customCss ?? "").replace(/<\/style/gi, "");
  const faviconUrl = rootData?.faviconUrl ?? null;
  const googleSiteVerification = rootData?.googleSiteVerification ?? "";
  const cfBeaconToken = rootData?.cloudflareWebAnalyticsToken ?? "";

  const themeStyle = {
    ...(primaryColor ? { ["--cms-primary" as string]: primaryColor } : {}),
    ...(accentColor ? { ["--cms-accent" as string]: accentColor } : {}),
  } as React.CSSProperties;

  return (
    <html
      lang={locale}
      dir={direction}
      data-theme-preset={preset}
      style={themeStyle}
    >
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content={primaryColor ?? "#2563eb"} />
        <link rel="manifest" href="/manifest.webmanifest" />
        {faviconUrl && <link rel="icon" href={faviconUrl} />}
        {googleSiteVerification && (
          <meta
            name="google-site-verification"
            content={googleSiteVerification}
          />
        )}
        <Meta />
        <Links />
        {customCss && (
          <style
            id="cms-custom-css"
            dangerouslySetInnerHTML={{ __html: customCss }}
          />
        )}
      </head>
      <body>
        <ThemeProvider initialPreset={rootData?.preset ?? "modern-magazine"}>
          {children}
        </ThemeProvider>
        <ScrollRestoration />
        <Scripts />
        {cfBeaconToken && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: cfBeaconToken })}
          />
        )}
      </body>
    </html>
  );
}

export default function App() {
  const rootData = useRouteLoaderData<typeof loader>("root");

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      window.location.protocol === "https:"
    ) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore service worker registration errors.
      });
    }
  }, []);

  if (rootData?.maintenanceActive) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4 text-center text-slate-900">
        <div className="max-w-lg rounded-3xl border border-slate-200 bg-white p-10 shadow-sm">
          <div className="mx-auto mb-4 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-bold tracking-wider text-amber-800 uppercase">
            Scheduled Maintenance
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950">
            {rootData.siteTitle}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {rootData.maintenanceMessage}
          </p>
          <a
            href="/admin/login"
            className="mt-6 inline-flex rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:border-slate-400 hover:text-slate-950"
          >
            Editorial Staff Sign In
          </a>
        </div>
      </div>
    );
  }
  return <Outlet />;
}

export function ErrorBoundary({ error: propError }: Route.ErrorBoundaryProps) {
  const routeError = useRouteError();
  const error = propError ?? routeError;
  let message = "Oops!";
  let details = "An unexpected error occurred.";

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "404" : "Error";
    details =
      error.status === 404
        ? "The requested page could not be found."
        : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--cms-bg)] px-4 py-20 text-center">
      <div className="max-w-lg rounded-[var(--cms-radius)] border border-[var(--cms-border)] border-t-4 border-t-[#c59b27] bg-[var(--cms-surface)] p-8 sm:p-12">
        <p className="text-xs font-bold uppercase tracking-widest text-[var(--cms-primary)]">
          Editorial Dispatch
        </p>
        <h1 className="mt-3 font-serif text-5xl font-bold tracking-tight text-[var(--cms-text)]">
          {message}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--cms-text-muted)]">
          {details}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a
            href="/"
            className="rounded-[var(--cms-radius)] bg-[var(--cms-primary)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
          >
            Return Home
          </a>
          <a
            href="/search"
            className="rounded-[var(--cms-radius)] border border-[var(--cms-border)] px-5 py-2.5 text-sm font-semibold text-[var(--cms-text)] transition hover:bg-[var(--cms-surface-muted)]"
          >
            Search Archive
          </a>
        </div>
      </div>
    </main>
  );
}
