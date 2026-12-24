import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { Form, useActionData, useLoaderData } from "react-router";
import { MediaPickerModal } from "~/components/admin/MediaPickerModal";
import {
  normalizeSiteSettings,
  THEME_PRESETS,
  type ThemePreset,
} from "~/components/theme/ThemeTokens";
import { PRO_HOMEPAGE_BLOCKS } from "~/lib/homepage-presets";
import { getTheme, listThemes, resolveThemeId } from "~/themes/registry";
import { getDb } from "~/db/client";
import {
  homepageBlockTypes,
  type HomepageBlockType,
  type Media,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { listMedia } from "~/services/media.server";
import {
  getSiteSettings,
  listCategories,
  listHomepageBlocks,
  saveHomepageBlocks,
  updateSiteSettings,
  type HomepageBlockInput,
} from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.appearance";

export function meta() {
  return [{ title: "Appearance & Homepage — Editorial Studio" }];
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

  const [blocks, rawSettings, categories, mediaItems] = await Promise.all([
    listHomepageBlocks(db, false),
    getSiteSettings(db),
    listCategories(db),
    listMedia(db, 60, 0),
  ]);

  const siteInfoRaw = asRecord(rawSettings.site_info);

  return {
    blocks,
    settings: normalizeSiteSettings(rawSettings),
    logoMediaId:
      typeof siteInfoRaw.logoMediaId === "number"
        ? siteInfoRaw.logoMediaId
        : null,
    faviconMediaId:
      typeof siteInfoRaw.faviconMediaId === "number"
        ? siteInfoRaw.faviconMediaId
        : null,
    categories,
    mediaItems,
    user,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const existingRaw = await getSiteSettings(db);
  const existingSiteInfo = asRecord(existingRaw.site_info);
  const existingTheme = asRecord(existingRaw.theme);
  const existingMonetization = asRecord(existingRaw.monetization);

  const rawPreset = String(
    formData.get("preset") ??
      formData.get("activeTheme") ??
      "modern-magazine",
  );
  const rawActiveTheme = String(formData.get("activeTheme") ?? rawPreset);
  const activeTheme = resolveThemeId(rawActiveTheme);
  const themeDef = getTheme(activeTheme);
  const preset: ThemePreset = THEME_PRESETS.includes(rawPreset as ThemePreset)
    ? (rawPreset as ThemePreset)
    : (activeTheme as ThemePreset);

  const primaryColor =
    String(formData.get("primaryColor") ?? themeDef.previewColors.primary).trim() ||
    themeDef.previewColors.primary;
  const accentColor =
    String(formData.get("accentColor") ?? themeDef.previewColors.accent).trim() ||
    themeDef.previewColors.accent;
  const customCss = String(
    formData.get("customCss") ?? existingTheme.customCss ?? "",
  );
  const locale = String(formData.get("locale") ?? "en").trim() || "en";
  const rawDirection = String(formData.get("direction") ?? "");
  const direction =
    rawDirection === "rtl" || (rawDirection !== "ltr" && locale.startsWith("ar"))
      ? "rtl"
      : "ltr";

  const logoMediaIdRaw = Number.parseInt(
    String(formData.get("logoMediaId") ?? ""),
    10,
  );
  const faviconMediaIdRaw = Number.parseInt(
    String(formData.get("faviconMediaId") ?? ""),
    10,
  );

  const adsenseClientId = String(
    formData.get("adsenseClientId") ?? "",
  ).trim();
  const headerSlotId = String(formData.get("headerSlotId") ?? "").trim();
  const sidebarSlotId = String(formData.get("sidebarSlotId") ?? "").trim();
  const inArticleSlotId = String(
    formData.get("inArticleSlotId") ?? "",
  ).trim();
  const adsEnabledPresent = formData.get("adsEnabledPresent") === "1";
  const adsEnabledRaw = formData.get("adsEnabled");
  const adsEnabled =
    adsEnabledRaw === "on" || adsEnabledRaw === "true"
      ? true
      : adsEnabledPresent
        ? false
        : Boolean(existingMonetization.enabled);

  await Promise.all([
    updateSiteSettings(db, "theme", {
      ...existingTheme,
      activeTheme,
      preset,
      primaryColor,
      accentColor,
      customCss,
    }),
    updateSiteSettings(db, "site_info", {
      ...existingSiteInfo,
      locale,
      direction,
      logoMediaId: Number.isFinite(logoMediaIdRaw) ? logoMediaIdRaw : null,
      faviconMediaId: Number.isFinite(faviconMediaIdRaw)
        ? faviconMediaIdRaw
        : null,
    }),
    updateSiteSettings(db, "monetization", {
      ...existingMonetization,
      adsenseClientId,
      headerSlotId,
      sidebarSlotId,
      inArticleSlotId,
      enabled: adsEnabled,
    }),
  ]);

  const blocksJsonRaw = formData.get("blocksJson");
  if (typeof blocksJsonRaw === "string" && blocksJsonRaw.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(blocksJsonRaw);
    } catch {
      return { error: "Invalid homepage blocks JSON." };
    }
    if (!Array.isArray(parsed)) {
      return { error: "Homepage blocks must be an array." };
    }
    const normalizedBlocks: HomepageBlockInput[] = parsed
      .filter((b): b is Record<string, unknown> =>
        Boolean(b && typeof b === "object"),
      )
      .filter((b) =>
        (homepageBlockTypes as readonly string[]).includes(String(b.type)),
      )
      .map((b, idx) => ({
        type: b.type as HomepageBlockType,
        title: typeof b.title === "string" ? b.title : null,
        configJson:
          typeof b.configJson === "string" && b.configJson.trim()
            ? b.configJson
            : "{}",
        sortOrder: typeof b.sortOrder === "number" ? b.sortOrder : idx,
        isEnabled: b.isEnabled !== false,
      }));

    await saveHomepageBlocks(db, normalizedBlocks);
  }

  await purgeContentCache(env.CACHE_KV);

  return {
    ok: true,
    message: "Appearance, theme, and homepage blocks saved. Edge cache purged.",
  };
}

interface EditableBlock {
  type: HomepageBlockType;
  title: string;
  configJson: string;
  sortOrder: number;
  isEnabled: boolean;
}

export default function AdminAppearanceRoute() {
  const {
    blocks: initialBlocks,
    settings,
    logoMediaId: initialLogoId,
    faviconMediaId: initialFaviconId,
    mediaItems,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  const themes = listThemes();
  const [activeTheme, setActiveTheme] = useState<string>(
    settings.theme.activeTheme,
  );
  const [preset, setPreset] = useState<ThemePreset>(settings.theme.preset);
  const [primaryColor, setPrimaryColor] = useState(settings.theme.primaryColor);
  const [accentColor, setAccentColor] = useState(settings.theme.accentColor);
  const [customCss, setCustomCss] = useState(settings.theme.customCss);
  const [locale, setLocale] = useState(settings.siteInfo.locale);
  const [direction, setDirection] = useState<"ltr" | "rtl">(
    settings.siteInfo.direction,
  );
  const [logoMediaId, setLogoMediaId] = useState<string>(
    initialLogoId ? String(initialLogoId) : "",
  );
  const [faviconMediaId, setFaviconMediaId] = useState<string>(
    initialFaviconId ? String(initialFaviconId) : "",
  );
  const [pickerTarget, setPickerTarget] = useState<
    "logo" | "favicon" | null
  >(null);

  const [blocks, setBlocks] = useState<EditableBlock[]>(
    initialBlocks.map((b, idx) => ({
      type: b.type,
      title: b.title ?? "",
      configJson: b.configJson ?? "{}",
      sortOrder: b.sortOrder ?? idx,
      isEnabled: b.isEnabled,
    })),
  );

  function updateBlocks(next: EditableBlock[]) {
    setBlocks(next.map((b, idx) => ({ ...b, sortOrder: idx })));
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved!);
    updateBlocks(copy);
  }

  function addBlockWithType(type: HomepageBlockType = "latest_stream") {
    const presets: Record<
      HomepageBlockType,
      { title: string; config: Record<string, unknown> }
    > = {
      breaking_bar: { title: "Breaking News", config: { limit: 6 } },
      hero_spotlight: { title: "Featured Spotlight", config: {} },
      category_grid: {
        title: "Section Spotlight",
        config: { categorySlug: "technology", limit: 4 },
      },
      latest_stream: { title: "Latest Stories", config: { limit: 8 } },
      video_strip: { title: "Video Reports", config: { limit: 4 } },
      photo_gallery: { title: "Photo Gallery", config: { limit: 6 } },
      ad_slot: { title: "Partner Spotlight", config: {} },
      newsletter_cta: {
        title: "Daily Editorial Briefing",
        config: {
          subtitle: "Verified reporting delivered to your inbox every morning.",
        },
      },
      poll: {
        title: "Reader Poll",
        config: {
          pollId: `poll-${Date.now()}`,
          question: "Which topic should our investigative desk cover next?",
          options: ["AI & Regulation", "Regional Economy", "Climate & Energy"],
        },
      },
      quote_callout: {
        title: "Editorial Manifesto",
        config: {
          quote:
            "Independent journalism built for clarity, speed, and accountability.",
          author: "Editorial Board",
          role: "EdgePress",
          tone: "dark",
        },
      },
      author_spotlight: { title: "Meet the Newsroom", config: {} },
      topic_hubs: { title: "Explore Sections", config: {} },
      cta_banner: {
        title: "Support Independent Journalism",
        config: {
          badge: "Membership",
          headline: "Read without limits across English & Arabic",
          description: "Subscribe to our morning briefing and special reports.",
          buttonLabel: "Subscribe Now",
          buttonUrl: "#newsletter-cta",
        },
      },
      editors_picks_mosaic: {
        title: "Editors' Picks",
        config: { limit: 6 },
      },
      magazine_feature_split: {
        title: "In Focus",
        config: { categorySlug: "culture", limit: 5 },
      },
      compact_news_list: {
        title: "News Wire",
        config: { limit: 6 },
      },
      opinion_columns: {
        title: "Opinion & Analysis",
        config: { limit: 3 },
      },
    };
    const chosen = presets[type];
    updateBlocks([
      ...blocks,
      {
        type,
        title: chosen.title,
        configJson: JSON.stringify(chosen.config),
        sortOrder: blocks.length,
        isEnabled: true,
      },
    ]);
  }

  function handleMediaSelect(selected: Media) {
    if (pickerTarget === "logo") {
      setLogoMediaId(String(selected.id));
    } else if (pickerTarget === "favicon") {
      setFaviconMediaId(String(selected.id));
    }
    setPickerTarget(null);
  }

  return (
    <div className="space-y-6">
      <div className="text-start">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          Appearance & Homepage Builder
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Customize theme presets, colors, RTL/LTR locale, AdSense slots, and
          reorderable homepage blocks.
        </p>
      </div>

      {actionData && "error" in actionData && actionData.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionData.error}
        </div>
      )}

      {actionData && "message" in actionData && actionData.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      <Form method="post" className="space-y-6">
        <input type="hidden" name="intent" value="save_appearance" />
        <input type="hidden" name="adsEnabledPresent" value="1" />
        <input type="hidden" name="blocksJson" value={JSON.stringify(blocks)} />

        {/* Theme & Localization */}
        <section className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Installed Themes &amp; Localization
              </h2>
              <p className="text-xs text-zinc-500">
                WordPress-style pluggable themes registered in{" "}
                <code>app/themes/</code>. Activate a theme or customize colors
                and CSS below.
              </p>
            </div>
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-700">
              {themes.length} Themes Installed
            </span>
          </div>

          <input type="hidden" name="activeTheme" value={activeTheme} />
          <input type="hidden" name="preset" value={preset} />
          <div className="grid gap-3 sm:grid-cols-3">
            {themes.map((theme) => {
              const selected = activeTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    setActiveTheme(theme.id);
                    setPreset(theme.id as ThemePreset);
                    setPrimaryColor(theme.previewColors.primary);
                    setAccentColor(theme.previewColors.accent);
                  }}
                  className={`rounded-xl border p-3.5 text-start transition ${
                    selected
                      ? "border-zinc-950 bg-zinc-50 ring-2 ring-zinc-950/10"
                      : "border-zinc-200 bg-white hover:border-zinc-400"
                  }`}
                >
                  <div
                    className="mb-3 overflow-hidden rounded-lg border border-zinc-200"
                    style={{ backgroundColor: theme.previewColors.background }}
                  >
                    <div
                      className="h-3 w-full"
                      style={{ backgroundColor: theme.previewColors.text }}
                    />
                    <div
                      className="h-1 w-full"
                      style={{ backgroundColor: theme.previewColors.primary }}
                    />
                    <div className="grid grid-cols-3 gap-1.5 p-2">
                      <div
                        className="col-span-2 h-8 rounded-xs"
                        style={{ backgroundColor: theme.previewColors.surface }}
                      />
                      <div className="col-span-1 space-y-1">
                        <div
                          className="h-2 rounded-xs"
                          style={{ backgroundColor: theme.previewColors.accent }}
                        />
                        <div className="h-2 rounded-xs bg-zinc-300/70" />
                        <div className="h-2 rounded-xs bg-zinc-200" />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-950">
                      {theme.name}
                    </div>
                    {selected && (
                      <span className="rounded-full bg-zinc-950 px-2 py-0.5 text-[10px] font-bold text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] leading-snug text-zinc-500">
                    {theme.description}
                  </div>
                  <div className="mt-2 text-[10px] font-medium text-zinc-400">
                    v{theme.version} · {theme.author}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Primary Color
              </label>
              <input
                type="text"
                name="primaryColor"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Accent Color
              </label>
              <input
                type="text"
                name="accentColor"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Locale
              </label>
              <select
                name="locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="en">English (en)</option>
                <option value="ar">Arabic (ar)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Direction
              </label>
              <select
                name="direction"
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value === "rtl" ? "rtl" : "ltr")
                }
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ltr">LTR</option>
                <option value="rtl">RTL</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
              Custom Theme CSS (Optional)
            </label>
            <textarea
              name="customCss"
              rows={3}
              value={customCss}
              onChange={(e) => setCustomCss(e.target.value)}
              placeholder=".prose-editorial { max-width: 72ch; }"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 pt-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Logo Media ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  name="logoMediaId"
                  value={logoMediaId}
                  onChange={(e) => setLogoMediaId(e.target.value)}
                  placeholder="Optional media ID"
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setPickerTarget("logo")}
                  className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Choose
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Favicon Media ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  name="faviconMediaId"
                  value={faviconMediaId}
                  onChange={(e) => setFaviconMediaId(e.target.value)}
                  placeholder="Optional media ID"
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setPickerTarget("favicon")}
                  className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Choose
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* AdSense / Monetization */}
        <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              AdSense & Monetization Slots
            </h2>
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
              <input
                type="checkbox"
                name="adsEnabled"
                defaultChecked={settings.monetization.enabled}
              />
              <span>Enable Ads</span>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              name="adsenseClientId"
              defaultValue={settings.monetization.adsenseClientId}
              placeholder="ca-pub-xxxxxxxxxxxxxxxx"
              className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
            />
            <input
              type="text"
              name="headerSlotId"
              defaultValue={settings.monetization.headerSlotId}
              placeholder="Header Slot ID"
              className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
            />
            <input
              type="text"
              name="sidebarSlotId"
              defaultValue={settings.monetization.sidebarSlotId}
              placeholder="Sidebar Slot ID"
              className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
            />
            <input
              type="text"
              name="inArticleSlotId"
              defaultValue={settings.monetization.inArticleSlotId}
              placeholder="In-Article Slot ID"
              className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
            />
          </div>
        </section>

        {/* Homepage Blocks */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Homepage Blocks ({blocks.length})
              </h2>
              <p className="text-xs text-zinc-500">
                Add custom WordPress-style blocks with pre-configured templates
                or customize their JSON below.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { type: "editors_picks_mosaic", label: "+ Mosaic" },
                  { type: "magazine_feature_split", label: "+ Feature Split" },
                  { type: "compact_news_list", label: "+ News Wire" },
                  { type: "opinion_columns", label: "+ Opinion" },
                  { type: "quote_callout", label: "+ Quote" },
                  { type: "author_spotlight", label: "+ Authors" },
                  { type: "topic_hubs", label: "+ Topic Hubs" },
                  { type: "cta_banner", label: "+ CTA Banner" },
                  { type: "poll", label: "+ Poll" },
                ] as const
              ).map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => addBlockWithType(item.type)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:border-zinc-400 hover:bg-zinc-100"
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateBlocks(PRO_HOMEPAGE_BLOCKS.map((b) => ({ ...b })))}
                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                Apply Pro Layout
              </button>
              <button
                type="button"
                onClick={() => addBlockWithType("latest_stream")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Block</span>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {blocks.map((block, idx) => (
              <div
                key={idx}
                className="grid items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-12"
              >
                <select
                  value={block.type}
                  onChange={(e) => {
                    const next = [...blocks];
                    next[idx] = {
                      ...block,
                      type: e.target.value as HomepageBlockType,
                    };
                    updateBlocks(next);
                  }}
                  className="sm:col-span-3 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  {homepageBlockTypes.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={block.title}
                  onChange={(e) => {
                    const next = [...blocks];
                    next[idx] = { ...block, title: e.target.value };
                    updateBlocks(next);
                  }}
                  placeholder="Section title"
                  className="sm:col-span-3 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                />

                <input
                  type="text"
                  value={block.configJson}
                  onChange={(e) => {
                    const next = [...blocks];
                    next[idx] = { ...block, configJson: e.target.value };
                    updateBlocks(next);
                  }}
                  placeholder='{"limit":6}'
                  className="sm:col-span-3 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                />

                <label className="sm:col-span-1 inline-flex items-center gap-1.5 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={block.isEnabled}
                    onChange={(e) => {
                      const next = [...blocks];
                      next[idx] = { ...block, isEnabled: e.target.checked };
                      updateBlocks(next);
                    }}
                  />
                  <span>On</span>
                </label>

                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => moveBlock(idx, -1)}
                    disabled={idx === 0}
                    className="rounded border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                    aria-label="Move block up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveBlock(idx, 1)}
                    disabled={idx === blocks.length - 1}
                    className="rounded border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                    aria-label="Move block down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateBlocks(blocks.filter((_, i) => i !== idx))
                    }
                    className="rounded border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                    aria-label="Remove block"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
          >
            <Save className="h-4 w-4" />
            <span>Save Appearance & Purge Cache</span>
          </button>
        </div>
      </Form>

      <MediaPickerModal
        isOpen={pickerTarget !== null}
        onClose={() => setPickerTarget(null)}
        onSelect={handleMediaSelect}
        initialMedia={mediaItems}
        title={
          pickerTarget === "logo" ? "Select Site Logo" : "Select Site Favicon"
        }
      />
    </div>
  );
}
