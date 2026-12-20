import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Moon, Palette, Sun } from "lucide-react";
import { getPublicTranslations } from "~/lib/i18n";
import { getTheme, resolveThemeId } from "~/themes/registry";

export const THEME_PRESETS = [
  "modern-magazine",
  "noir-press",
  "minimal-journal",
  "editorial-magazine",
  "viral-trend",
] as const;
export type ThemePreset = (typeof THEME_PRESETS)[number];
export type ColorMode = "light" | "dark";

export interface SiteInfoSettings {
  title: string;
  tagline: string;
  locale: string;
  direction: "ltr" | "rtl";
  contactEmail: string;
  copyrightText: string;
  logoMediaId: number | null;
  faviconMediaId: number | null;
  logoUrl: string | null;
  faviconUrl: string | null;
}

export interface ThemeSettings {
  activeTheme: string;
  preset: ThemePreset;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  customCss: string;
}

export interface MonetizationSettings {
  adsenseClientId: string;
  headerSlotId: string;
  sidebarSlotId: string;
  inArticleSlotId: string;
  enabled: boolean;
}

export interface SocialSettings {
  twitter?: string;
  youtube?: string;
  instagram?: string;
  facebook?: string;
  linkedin?: string;
  telegram?: string;
}

export interface AnnouncementSettings {
  enabled: boolean;
  text: string;
  linkUrl: string;
  tone: "info" | "breaking" | "promo";
}

export interface FeatureFlagsSettings {
  enableComments: boolean;
  commentsModerationMode: "auto" | "manual";
  enableReactions: boolean;
  enableAudioPlayer: boolean;
  enableSearchShortcut: boolean;
  enableNewsletter: boolean;
  showReadingTime: boolean;
  showViewCounts: boolean;
}

export interface AnalyticsSettings {
  googleSiteVerification: string;
  cloudflareWebAnalyticsToken: string;
}

export interface MaintenanceSettings {
  enabled: boolean;
  message: string;
}

export interface NormalizedSiteSettings {
  siteInfo: SiteInfoSettings;
  theme: ThemeSettings;
  monetization: MonetizationSettings;
  social: SocialSettings;
  announcement: AnnouncementSettings;
  features: FeatureFlagsSettings;
  analytics: AnalyticsSettings;
  maintenance: MaintenanceSettings;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed > 0 ? parsed : null;
  }
  return null;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return fallback;
}

export function isSafeCssColor(value: string | undefined | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed);
}

export function normalizeSiteSettings(
  raw: Record<string, unknown>,
): NormalizedSiteSettings {
  const siteInfoRaw = asRecord(raw.site_info);
  const themeRaw = asRecord(raw.theme);
  const monetizationRaw = asRecord(raw.monetization);
  const socialRaw = asRecord(raw.social);
  const announcementRaw = asRecord(raw.announcement);
  const featuresRaw = asRecord(raw.features);
  const analyticsRaw = asRecord(raw.analytics);
  const maintenanceRaw = asRecord(raw.maintenance);

  const locale = asString(siteInfoRaw.locale, "en");
  const rawDir = siteInfoRaw.direction;
  const direction: "ltr" | "rtl" =
    rawDir === "rtl" || (rawDir !== "ltr" && locale.startsWith("ar"))
      ? "rtl"
      : "ltr";

  const rawActiveTheme =
    typeof themeRaw.activeTheme === "string"
      ? themeRaw.activeTheme
      : typeof themeRaw.preset === "string"
        ? themeRaw.preset
        : "modern-magazine";
  const activeTheme = resolveThemeId(rawActiveTheme);
  const themeDef = getTheme(activeTheme);
  const rawPreset = themeRaw.preset;
  const preset: ThemePreset = THEME_PRESETS.includes(rawPreset as ThemePreset)
    ? (rawPreset as ThemePreset)
    : (activeTheme as ThemePreset);

  const rawPrimary = asString(themeRaw.primaryColor, themeDef.previewColors.primary);
  const rawAccent = asString(themeRaw.accentColor, themeDef.previewColors.accent);
  const isLegacySeedPair =
    rawPrimary.trim().toLowerCase() === "#0f766e" &&
    rawAccent.trim().toLowerCase() === "#dc2626";

  return {
    siteInfo: {
      title: asString(siteInfoRaw.title, "EdgePress"),
      tagline: asString(
        siteInfoRaw.tagline,
        "Independent bilingual journalism built for the edge.",
      ),
      locale,
      direction,
      contactEmail:
        typeof siteInfoRaw.contactEmail === "string"
          ? siteInfoRaw.contactEmail
          : "",
      copyrightText:
        typeof siteInfoRaw.copyrightText === "string"
          ? siteInfoRaw.copyrightText
          : "",
      logoMediaId: asPositiveInt(siteInfoRaw.logoMediaId),
      faviconMediaId: asPositiveInt(siteInfoRaw.faviconMediaId),
      logoUrl:
        typeof siteInfoRaw.logoUrl === "string" &&
        siteInfoRaw.logoUrl.startsWith("/media/")
          ? siteInfoRaw.logoUrl
          : null,
      faviconUrl:
        typeof siteInfoRaw.faviconUrl === "string" &&
        siteInfoRaw.faviconUrl.startsWith("/media/")
          ? siteInfoRaw.faviconUrl
          : null,
    },
    theme: {
      activeTheme,
      preset,
      primaryColor: isLegacySeedPair ? themeDef.previewColors.primary : rawPrimary,
      accentColor: isLegacySeedPair ? themeDef.previewColors.accent : rawAccent,
      backgroundColor: asString(
        themeRaw.backgroundColor,
        themeDef.previewColors.background,
      ),
      surfaceColor: asString(
        themeRaw.surfaceColor,
        themeDef.previewColors.surface,
      ),
      textColor: asString(themeRaw.textColor, themeDef.previewColors.text),
      customCss:
        typeof themeRaw.customCss === "string" ? themeRaw.customCss : "",
    },
    monetization: {
      adsenseClientId:
        typeof monetizationRaw.adsenseClientId === "string"
          ? monetizationRaw.adsenseClientId
          : "",
      headerSlotId:
        typeof monetizationRaw.headerSlotId === "string"
          ? monetizationRaw.headerSlotId
          : "",
      sidebarSlotId:
        typeof monetizationRaw.sidebarSlotId === "string"
          ? monetizationRaw.sidebarSlotId
          : "",
      inArticleSlotId:
        typeof monetizationRaw.inArticleSlotId === "string"
          ? monetizationRaw.inArticleSlotId
          : "",
      enabled: Boolean(monetizationRaw.enabled),
    },
    social: {
      twitter:
        typeof socialRaw.twitter === "string" ? socialRaw.twitter : undefined,
      youtube:
        typeof socialRaw.youtube === "string" ? socialRaw.youtube : undefined,
      instagram:
        typeof socialRaw.instagram === "string" ? socialRaw.instagram : undefined,
      facebook:
        typeof socialRaw.facebook === "string" ? socialRaw.facebook : undefined,
      linkedin:
        typeof socialRaw.linkedin === "string" ? socialRaw.linkedin : undefined,
      telegram:
        typeof socialRaw.telegram === "string" ? socialRaw.telegram : undefined,
    },
    announcement: {
      enabled: asBool(announcementRaw.enabled, false),
      text:
        typeof announcementRaw.text === "string" ? announcementRaw.text : "",
      linkUrl:
        typeof announcementRaw.linkUrl === "string"
          ? announcementRaw.linkUrl
          : "",
      tone:
        announcementRaw.tone === "breaking" || announcementRaw.tone === "promo"
          ? announcementRaw.tone
          : "info",
    },
    features: {
      enableComments: asBool(featuresRaw.enableComments, true),
      commentsModerationMode:
        featuresRaw.commentsModerationMode === "manual" ? "manual" : "auto",
      enableReactions: asBool(featuresRaw.enableReactions, true),
      enableAudioPlayer: asBool(featuresRaw.enableAudioPlayer, true),
      enableSearchShortcut: asBool(featuresRaw.enableSearchShortcut, true),
      enableNewsletter: asBool(featuresRaw.enableNewsletter, true),
      showReadingTime: asBool(featuresRaw.showReadingTime, true),
      showViewCounts: asBool(featuresRaw.showViewCounts, true),
    },
    analytics: {
      googleSiteVerification:
        typeof analyticsRaw.googleSiteVerification === "string"
          ? analyticsRaw.googleSiteVerification
          : "",
      cloudflareWebAnalyticsToken:
        typeof analyticsRaw.cloudflareWebAnalyticsToken === "string"
          ? analyticsRaw.cloudflareWebAnalyticsToken
          : "",
    },
    maintenance: {
      enabled: asBool(maintenanceRaw.enabled, false),
      message:
        typeof maintenanceRaw.message === "string" &&
        maintenanceRaw.message.trim().length > 0
          ? maintenanceRaw.message
          : "We are performing scheduled editorial maintenance. Please check back shortly.",
    },
  };
}

interface ThemeContextValue {
  preset: ThemePreset;
  setPreset: (preset: ThemePreset) => void;
  colorMode: ColorMode;
  toggleColorMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preset: "editorial-magazine",
  setPreset: () => {},
  colorMode: "light",
  toggleColorMode: () => {},
});

const PRESET_STORAGE_KEY = "cms_theme_preset";
const MODE_STORAGE_KEY = "cms_color_mode";

export function ThemeProvider({
  initialPreset = "editorial-magazine",
  children,
}: {
  initialPreset?: ThemePreset;
  children: ReactNode;
}) {
  const [preset, setPresetState] = useState<ThemePreset>(initialPreset);
  const [colorMode, setColorMode] = useState<ColorMode>("light");

  useEffect(() => {
    try {
      const savedPreset = window.localStorage.getItem(PRESET_STORAGE_KEY);
      if (savedPreset && THEME_PRESETS.includes(savedPreset as ThemePreset)) {
        setPresetState(savedPreset as ThemePreset);
      }
      const savedMode = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (savedMode === "dark" || savedMode === "light") {
        setColorMode(savedMode);
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme-preset", preset);
    root.setAttribute("data-color-mode", colorMode);
    if (colorMode === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [preset, colorMode]);

  const setPreset = (next: ThemePreset) => {
    setPresetState(next);
    try {
      window.localStorage.setItem(PRESET_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  };

  const toggleColorMode = () => {
    setColorMode((prev) => {
      const next: ColorMode = prev === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem(MODE_STORAGE_KEY, next);
      } catch {
        // Ignore
      }
      return next;
    });
  };

  return (
    <ThemeContext.Provider
      value={{ preset, setPreset, colorMode, toggleColorMode }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

const PRESET_LABELS: Record<ThemePreset, string> = {
  "modern-magazine": "Modern Magazine",
  "noir-press": "Noir Press",
  "minimal-journal": "Minimal Journal",
  "editorial-magazine": "Editorial",
  "viral-trend": "Viral Trend",
};

export function ThemeControls({
  showPresetSwitcher = false,
  locale = "en",
}: {
  showPresetSwitcher?: boolean;
  locale?: string;
} = {}) {
  const { preset, setPreset, colorMode, toggleColorMode } = useTheme();
  const t = getPublicTranslations(locale);

  return (
    <div className="flex items-center gap-2 text-xs">
      {showPresetSwitcher && (
        <label className="flex items-center gap-1.5 rounded-[var(--cms-radius)] border border-white/15 bg-white/5 px-2 py-1 text-zinc-300">
          <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">Theme Preset</span>
          <select
            aria-label="Theme Preset"
            value={preset}
            onChange={(e) => setPreset(e.target.value as ThemePreset)}
            className="bg-transparent text-xs font-medium text-zinc-100 focus:outline-none [&>option]:bg-[#0b0e14] [&>option]:text-zinc-100"
          >
            {THEME_PRESETS.map((p) => (
              <option key={p} value={p}>
                {PRESET_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
      )}

      <button
        type="button"
        onClick={toggleColorMode}
        aria-label={
          colorMode === "dark" ? "Switch to light mode" : "Switch to dark mode"
        }
        className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/20 hover:text-white"
      >
        {colorMode === "dark" ? (
          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">
          {colorMode === "dark" ? t.lightMode : t.darkMode}
        </span>
      </button>
    </div>
  );
}
