import { Check, Code2, ExternalLink, Palette, Sliders } from "lucide-react";
import { Form, Link, useActionData, useLoaderData } from "react-router";
import { normalizeSiteSettings, type ThemePreset } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { getSiteSettings, updateSiteSettings } from "~/services/taxonomy.server";
import { getTheme, listThemes, resolveThemeId } from "~/themes/registry";
import type { Route } from "./+types/admin.themes";

export function meta() {
  return [{ title: "Themes — Editorial Studio" }];
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);
  const raw = await getSiteSettings(db);
  const settings = normalizeSiteSettings(raw);

  return {
    themes: listThemes(),
    activeThemeId: settings.theme.activeTheme,
    settings,
    user,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const requestedId = String(formData.get("themeId") ?? "");
  const activeTheme = resolveThemeId(requestedId);
  const theme = getTheme(activeTheme);

  const existingRaw = await getSiteSettings(db);
  const existingTheme = asRecord(existingRaw.theme);

  await updateSiteSettings(db, "theme", {
    ...existingTheme,
    activeTheme,
    preset: activeTheme as ThemePreset,
    primaryColor: theme.previewColors.primary,
    accentColor: theme.previewColors.accent,
    backgroundColor: theme.previewColors.background,
    surfaceColor: theme.previewColors.surface,
    textColor: theme.previewColors.text,
  });

  await purgeContentCache(env.CACHE_KV);

  return {
    ok: true,
    message: `Activated "${theme.name}" theme and purged edge cache.`,
  };
}

export default function AdminThemesRoute() {
  const { themes, activeThemeId } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-6 text-start">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-950">
            <Palette className="h-6 w-6 text-blue-600" aria-hidden="true" />
            <span>Themes</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            WordPress-style pluggable themes registered under{" "}
            <code>app/themes/</code>. Activate a theme to switch masthead,
            cards, container width, and palette.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/admin/appearance"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Customize &amp; Blocks</span>
          </Link>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>View Live Site</span>
          </a>
        </div>
      </div>

      {actionData?.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      {/* Themes Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {themes.map((theme) => {
          const isActive = activeThemeId === theme.id;
          return (
            <div
              key={theme.id}
              className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                isActive
                  ? "border-zinc-950 ring-2 ring-zinc-950/10"
                  : "border-zinc-200 hover:border-zinc-400"
              }`}
            >
              {/* Live Wireframe Preview */}
              <div
                className="border-b border-zinc-200 p-4"
                style={{ backgroundColor: theme.previewColors.background }}
              >
                <div
                  className="overflow-hidden border border-zinc-200/80 shadow-xs"
                  style={{
                    borderRadius: theme.defaultRadius,
                    backgroundColor: theme.previewColors.surface,
                  }}
                >
                  <div
                    className="flex h-6 items-center justify-between px-3"
                    style={{
                      backgroundColor:
                        theme.layout.mastheadVariant === "broadsheet"
                          ? theme.previewColors.text
                          : theme.previewColors.surface,
                      borderBottom: `2px solid ${theme.previewColors.primary}`,
                    }}
                  >
                    <span
                      className="h-2 w-16 rounded-xs"
                      style={{
                        backgroundColor:
                          theme.layout.mastheadVariant === "broadsheet"
                            ? "#ffffff"
                            : theme.previewColors.text,
                      }}
                    />
                    <span
                      className="h-2 w-8 rounded-full"
                      style={{ backgroundColor: theme.previewColors.primary }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-3">
                    <div
                      className="col-span-2 h-20 rounded-xs p-2"
                      style={{
                        backgroundColor: theme.previewColors.background,
                        border:
                          theme.layout.cardVariant === "bordered"
                            ? `1px solid ${theme.previewColors.text}`
                            : "1px solid #e2e8f0",
                      }}
                    >
                      <div
                        className="h-2 w-10 rounded-full"
                        style={{ backgroundColor: theme.previewColors.accent }}
                      />
                      <div className="mt-2 h-2.5 w-4/5 rounded-xs bg-zinc-400/60" />
                      <div className="mt-1 h-2 w-2/3 rounded-xs bg-zinc-300/60" />
                    </div>
                    <div className="col-span-1 space-y-2">
                      <div className="h-9 rounded-xs bg-zinc-200/70" />
                      <div className="h-9 rounded-xs bg-zinc-200/70" />
                    </div>
                  </div>
                  <div
                    className="h-4 w-full"
                    style={{
                      backgroundColor:
                        theme.layout.footerVariant === "light"
                          ? theme.previewColors.background
                          : theme.previewColors.text,
                    }}
                  />
                </div>
              </div>

              {/* Theme Details */}
              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-zinc-950">
                      {theme.name}
                    </h2>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-zinc-950 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        <Check className="h-3 w-3" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
                    {theme.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700">
                      {theme.layout.containerClass}
                    </span>
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 capitalize">
                      {theme.layout.mastheadVariant} header
                    </span>
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 capitalize">
                      {theme.layout.cardVariant} cards
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-zinc-100 pt-4">
                  <span className="text-[11px] text-zinc-500">
                    v{theme.version} · {theme.author}
                  </span>
                  {isActive ? (
                    <Link
                      to="/admin/appearance"
                      className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                    >
                      Customize
                    </Link>
                  ) : (
                    <Form method="post">
                      <input type="hidden" name="themeId" value={theme.id} />
                      <button
                        type="submit"
                        className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Activate
                      </button>
                    </Form>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Developer Extension Guide */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <Code2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <span>Developing Custom Themes</span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
          Create a new theme module in{" "}
          <code>app/themes/&lt;your-theme&gt;/index.ts</code> exporting a{" "}
          <code>CmsTheme</code> object (defining preview colors,{" "}
          <code>layout</code> config, and <code>cssVariables</code>), then
          register it in <code>app/themes/registry.ts</code>. It will appear
          automatically in this Themes gallery.
        </p>
      </section>
    </div>
  );
}
