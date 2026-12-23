import {
  BarChart3,
  FileCode2,
  Globe,
  Megaphone,
  RefreshCw,
  Save,
  Share2,
  ShieldAlert,
  Sliders,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { data, Form, useActionData, useLoaderData } from "react-router";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { seedDemoData, topUpDemoArticles } from "~/services/seed.server";
import { getSiteSettings, updateSiteSettings } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.settings";

export function meta() {
  return [{ title: "Site Control Center — Editorial Studio" }];
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function readCheckbox(
  formData: FormData,
  name: string,
  present: boolean,
  fallback: boolean,
): boolean {
  const val = formData.get(name);
  if (val === "on" || val === "true" || val === "1") return true;
  return present ? false : fallback;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin"]);
  const db = getDb(env.DB);
  const raw = await getSiteSettings(db);
  const settings = normalizeSiteSettings(raw);

  const robotsTxt =
    typeof raw.robotsTxt === "string"
      ? raw.robotsTxt
      : "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/";
  const adsTxt = typeof raw.adsTxt === "string" ? raw.adsTxt : "";

  return {
    settings,
    robotsTxt,
    adsTxt,
    user,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "save");

  if (intent === "purge_cache") {
    await purgeContentCache(env.CACHE_KV);
    return { ok: true, message: "Edge cache purged across all KV keys." };
  }

  if (intent === "seed_demo") {
    const result = await seedDemoData(db, env.DB);
    if (!result.seeded) {
      const added = await topUpDemoArticles(db, env.DB);
      await purgeContentCache(env.CACHE_KV);
      return {
        ok: true,
        message:
          added > 0
            ? `Added ${added} new bilingual demo stories and purged edge cache.`
            : "All demo content is already loaded.",
      };
    }
    await purgeContentCache(env.CACHE_KV);
    return {
      ok: true,
      message: "Demo magazine content loaded and edge cache purged.",
    };
  }

  const existingRaw = await getSiteSettings(db);
  const existingNormalized = normalizeSiteSettings(existingRaw);
  const existingSiteInfo = asRecord(existingRaw.site_info);

  const title = String(formData.get("title") ?? "").trim() || "EdgePress";
  const tagline = String(formData.get("tagline") ?? "").trim();
  const locale =
    String(formData.get("locale") ?? existingSiteInfo.locale ?? "en").trim() ||
    "en";
  const rawDirection = String(formData.get("direction") ?? "");
  const direction =
    rawDirection === "rtl" || (rawDirection !== "ltr" && locale.startsWith("ar"))
      ? "rtl"
      : "ltr";
  const contactEmail = String(
    formData.get("contactEmail") ?? existingNormalized.siteInfo.contactEmail,
  ).trim();
  const copyrightText = String(
    formData.get("copyrightText") ?? existingNormalized.siteInfo.copyrightText,
  ).trim();

  const social = {
    twitter: String(formData.get("twitter") ?? "").trim(),
    youtube: String(formData.get("youtube") ?? "").trim(),
    instagram: String(formData.get("instagram") ?? "").trim(),
    facebook: String(formData.get("facebook") ?? "").trim(),
    linkedin: String(
      formData.get("linkedin") ?? existingNormalized.social.linkedin ?? "",
    ).trim(),
    telegram: String(
      formData.get("telegram") ?? existingNormalized.social.telegram ?? "",
    ).trim(),
  };

  const announcementPresent = formData.get("announcementPresent") === "1";
  const rawTone = String(
    formData.get("announcementTone") ?? existingNormalized.announcement.tone,
  );
  const announcement = {
    enabled: readCheckbox(
      formData,
      "announcementEnabled",
      announcementPresent,
      existingNormalized.announcement.enabled,
    ),
    text: String(
      formData.get("announcementText") ?? existingNormalized.announcement.text,
    ).trim(),
    linkUrl: String(
      formData.get("announcementLinkUrl") ??
        existingNormalized.announcement.linkUrl,
    ).trim(),
    tone:
      rawTone === "breaking" || rawTone === "promo" ? rawTone : ("info" as const),
  };

  const featuresPresent = formData.get("featuresPresent") === "1";
  const rawModeration = String(
    formData.get("commentsModerationMode") ??
      existingNormalized.features.commentsModerationMode,
  );
  const features = {
    enableComments: readCheckbox(
      formData,
      "enableComments",
      featuresPresent,
      existingNormalized.features.enableComments,
    ),
    commentsModerationMode:
      rawModeration === "manual" ? ("manual" as const) : ("auto" as const),
    enableReactions: readCheckbox(
      formData,
      "enableReactions",
      featuresPresent,
      existingNormalized.features.enableReactions,
    ),
    enableAudioPlayer: readCheckbox(
      formData,
      "enableAudioPlayer",
      featuresPresent,
      existingNormalized.features.enableAudioPlayer,
    ),
    enableSearchShortcut: readCheckbox(
      formData,
      "enableSearchShortcut",
      featuresPresent,
      existingNormalized.features.enableSearchShortcut,
    ),
    enableNewsletter: readCheckbox(
      formData,
      "enableNewsletter",
      featuresPresent,
      existingNormalized.features.enableNewsletter,
    ),
    showReadingTime: readCheckbox(
      formData,
      "showReadingTime",
      featuresPresent,
      existingNormalized.features.showReadingTime,
    ),
    showViewCounts: readCheckbox(
      formData,
      "showViewCounts",
      featuresPresent,
      existingNormalized.features.showViewCounts,
    ),
  };

  const analytics = {
    googleSiteVerification: String(
      formData.get("googleSiteVerification") ??
        existingNormalized.analytics.googleSiteVerification,
    ).trim(),
    cloudflareWebAnalyticsToken: String(
      formData.get("cloudflareWebAnalyticsToken") ??
        existingNormalized.analytics.cloudflareWebAnalyticsToken,
    ).trim(),
  };

  const maintenancePresent = formData.get("maintenancePresent") === "1";
  const maintenance = {
    enabled: readCheckbox(
      formData,
      "maintenanceEnabled",
      maintenancePresent,
      existingNormalized.maintenance.enabled,
    ),
    message:
      String(
        formData.get("maintenanceMessage") ??
          existingNormalized.maintenance.message,
      ).trim() ||
      "We are performing scheduled editorial maintenance. Please check back shortly.",
  };

  const robotsTxt = String(formData.get("robotsTxt") ?? "");
  const adsTxt = String(formData.get("adsTxt") ?? "");

  await Promise.all([
    updateSiteSettings(db, "site_info", {
      ...existingSiteInfo,
      title,
      tagline,
      locale,
      direction,
      contactEmail,
      copyrightText,
    }),
    updateSiteSettings(db, "social", social),
    updateSiteSettings(db, "announcement", announcement),
    updateSiteSettings(db, "features", features),
    updateSiteSettings(db, "analytics", analytics),
    updateSiteSettings(db, "maintenance", maintenance),
    updateSiteSettings(db, "robotsTxt", robotsTxt),
    updateSiteSettings(db, "adsTxt", adsTxt),
  ]);

  await purgeContentCache(env.CACHE_KV);

  return data(
    {
      ok: true,
      message: "Site Control Center settings saved and edge cache purged.",
    },
    {
      headers: {
        "Set-Cookie": "cms_lang=; Path=/; Max-Age=0; SameSite=Lax",
      },
    },
  );
}

export default function AdminSettingsRoute() {
  const { settings, robotsTxt, adsTxt } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const [locale, setLocale] = useState(settings.siteInfo.locale);
  const [direction, setDirection] = useState<"ltr" | "rtl">(
    settings.siteInfo.direction,
  );

  useEffect(() => {
    setLocale(settings.siteInfo.locale);
    setDirection(settings.siteInfo.direction);
  }, [settings.siteInfo.locale, settings.siteInfo.direction]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            Site Control Center
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Manage publication identity, reader experience toggles, announcement
            banners, web analytics, and edge governance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Form method="post">
            <input type="hidden" name="intent" value="seed_demo" />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg border border-teal-700 bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              <Sparkles className="h-4 w-4" />
              <span>Load Demo Content</span>
            </button>
          </Form>

          <Form method="post">
            <input type="hidden" name="intent" value="purge_cache" />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Purge Cache</span>
            </button>
          </Form>
        </div>
      </div>

      {actionData && "message" in actionData && actionData.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      <Form method="post" className="space-y-6">
        <input type="hidden" name="intent" value="save" />
        <input type="hidden" name="announcementPresent" value="1" />
        <input type="hidden" name="featuresPresent" value="1" />
        <input type="hidden" name="maintenancePresent" value="1" />

        {/* 1. Publication Identity & Localization */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
            <Globe className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Publication Identity &amp; Localization
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Site Title
              </label>
              <input
                type="text"
                name="title"
                required
                defaultValue={settings.siteInfo.title}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Tagline
              </label>
              <input
                type="text"
                name="tagline"
                defaultValue={settings.siteInfo.tagline}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Default Language (Locale)
              </label>
              <select
                name="locale"
                value={locale}
                onChange={(e) => {
                  const next = e.target.value;
                  setLocale(next);
                  setDirection(next.startsWith("ar") ? "rtl" : "ltr");
                }}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="en">English (en)</option>
                <option value="ar">العربية — Arabic (ar)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Layout Direction (LTR / RTL)
              </label>
              <select
                name="direction"
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value === "rtl" ? "rtl" : "ltr")
                }
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ltr">Left-to-Right (LTR)</option>
                <option value="rtl">Right-to-Left (RTL)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Newsroom Contact Email
              </label>
              <input
                type="email"
                name="contactEmail"
                defaultValue={settings.siteInfo.contactEmail}
                placeholder="desk@example.com"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Custom Footer Copyright Line
              </label>
              <input
                type="text"
                name="copyrightText"
                defaultValue={settings.siteInfo.copyrightText}
                placeholder="Leave blank for automatic © Year Publication"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        {/* 2. Top Announcement Banner */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-zinc-100 pb-3">
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-rose-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-zinc-900">
                Announcement Banner
              </h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800">
              <input
                type="checkbox"
                name="announcementEnabled"
                defaultChecked={settings.announcement.enabled}
              />
              <span>Show Banner Above Masthead</span>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Banner Message
              </label>
              <input
                type="text"
                name="announcementText"
                defaultValue={settings.announcement.text}
                placeholder="Special Report: Read our new bilingual edge journalism series"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Optional Link URL
              </label>
              <input
                type="text"
                name="announcementLinkUrl"
                defaultValue={settings.announcement.linkUrl}
                placeholder="/category/technology"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Tone
              </label>
              <select
                name="announcementTone"
                defaultValue={settings.announcement.tone}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="info">Editorial (Blue)</option>
                <option value="breaking">Alert (Rose)</option>
                <option value="promo">Highlight (Amber)</option>
              </select>
            </div>
          </div>
        </section>

        {/* 3. Reader Experience & Feature Toggles */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
            <Sliders className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Reader Experience &amp; Feature Controls
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="enableComments"
                defaultChecked={settings.features.enableComments}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  Threaded Comments
                </div>
                <div className="text-xs text-zinc-500">
                  Allow readers to post and upvote comments
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="enableReactions"
                defaultChecked={settings.features.enableReactions}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  Story Reactions
                </div>
                <div className="text-xs text-zinc-500">
                  Show Insightful / Important / Well-Reported bar
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="enableSearchShortcut"
                defaultChecked={settings.features.enableSearchShortcut}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  ⌘K Quick Search Palette
                </div>
                <div className="text-xs text-zinc-500">
                  Enable instant FTS5 search modal
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="enableNewsletter"
                defaultChecked={settings.features.enableNewsletter}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  Newsletter Signups
                </div>
                <div className="text-xs text-zinc-500">
                  Show Daily Briefing signup cards
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="showReadingTime"
                defaultChecked={settings.features.showReadingTime}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  Reading Time Badges
                </div>
                <div className="text-xs text-zinc-500">
                  Display estimated minutes on stories
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-sm">
              <input
                type="checkbox"
                name="showViewCounts"
                defaultChecked={settings.features.showViewCounts}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-zinc-900">
                  Public View Counters
                </div>
                <div className="text-xs text-zinc-500">
                  Show view counts in article headers
                </div>
              </div>
            </label>

            <div className="rounded-lg border border-zinc-200 p-3 sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-zinc-700 uppercase">
                Comment Moderation Mode
              </label>
              <select
                name="commentsModerationMode"
                defaultValue={settings.features.commentsModerationMode}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="auto">
                  Auto-Publish (Publish immediately, moderate in /admin/comments)
                </option>
                <option value="manual">
                  Pre-Approval Required (Hold reader comments as Pending)
                </option>
              </select>
            </div>
          </div>
        </section>

        {/* 4. Web Analytics & Verification */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
            <BarChart3 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Analytics &amp; Search Verification
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Cloudflare Web Analytics Token
              </label>
              <input
                type="text"
                name="cloudflareWebAnalyticsToken"
                defaultValue={settings.analytics.cloudflareWebAnalyticsToken}
                placeholder="32-character beacon token"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                Google Site Verification Code
              </label>
              <input
                type="text"
                name="googleSiteVerification"
                defaultValue={settings.analytics.googleSiteVerification}
                placeholder="google-site-verification meta content"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
        </section>

        {/* 5. Social Channels */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
            <Share2 className="h-4 w-4 text-sky-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Social Channels
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              name="twitter"
              defaultValue={settings.social.twitter ?? ""}
              placeholder="X / Twitter URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              name="youtube"
              defaultValue={settings.social.youtube ?? ""}
              placeholder="YouTube URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              name="instagram"
              defaultValue={settings.social.instagram ?? ""}
              placeholder="Instagram URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              name="facebook"
              defaultValue={settings.social.facebook ?? ""}
              placeholder="Facebook URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              name="linkedin"
              defaultValue={settings.social.linkedin ?? ""}
              placeholder="LinkedIn URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              name="telegram"
              defaultValue={settings.social.telegram ?? ""}
              placeholder="Telegram Channel URL"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>
        </section>

        {/* 6. Maintenance Mode */}
        <section className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-amber-200/60 pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="h-4 w-4 text-amber-600"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-zinc-900">
                Maintenance Mode
              </h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-950">
              <input
                type="checkbox"
                name="maintenanceEnabled"
                defaultChecked={settings.maintenance.enabled}
              />
              <span>Enable Public Maintenance Screen</span>
            </label>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
              Maintenance Notice (Logged-in staff still bypass this screen)
            </label>
            <input
              type="text"
              name="maintenanceMessage"
              defaultValue={settings.maintenance.message}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </section>

        {/* 7. Crawlers & Monetization Files */}
        <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
            <FileCode2 className="h-4 w-4 text-zinc-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-zinc-900">
              Crawlers &amp; Monetization Files
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                robots.txt
              </label>
              <textarea
                name="robotsTxt"
                rows={5}
                defaultValue={robotsTxt}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                ads.txt
              </label>
              <textarea
                name="adsTxt"
                rows={5}
                defaultValue={adsTxt}
                placeholder="google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800"
          >
            <Save className="h-4 w-4" />
            <span>Save Control Center Settings</span>
          </button>
        </div>
      </Form>
    </div>
  );
}
