import { Bookmark, Menu, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { MenuItem } from "~/db/schema";
import {
  ThemeControls,
  type NormalizedSiteSettings,
} from "~/components/theme/ThemeTokens";
import {
  getPublicTranslations,
  localizeTagline,
} from "~/lib/i18n";
import { getTheme } from "~/themes/registry";

interface MastheadProps {
  settings: NormalizedSiteSettings;
  socialMenu: MenuItem[];
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  searchQuery?: string;
  currentPath?: string;
}

export function Masthead({
  settings,
  mobileMenuOpen,
  onToggleMobileMenu,
  searchQuery = "",
  currentPath = "/",
}: MastheadProps) {
  const [query, setQuery] = useState(searchQuery);
  const [savedCount, setSavedCount] = useState(0);
  const isArabic = settings.siteInfo.locale.startsWith("ar");
  const t = getPublicTranslations(settings.siteInfo.locale);
  const activeTheme = getTheme(settings.theme.activeTheme);
  const { containerClass, mastheadVariant } = activeTheme.layout;

  useEffect(() => {
    const syncCount = () => {
      try {
        const raw = window.localStorage.getItem("cms_bookmarks");
        const list = raw ? (JSON.parse(raw) as unknown[]) : [];
        setSavedCount(Array.isArray(list) ? list.length : 0);
      } catch {
        setSavedCount(0);
      }
    };
    syncCount();
    window.addEventListener("storage", syncCount);
    return () => window.removeEventListener("storage", syncCount);
  }, []);
  const tagline = localizeTagline(
    settings.siteInfo.tagline,
    settings.siteInfo.locale,
  );
  const formattedDate = new Intl.DateTimeFormat(
    isArabic ? "ar-EG" : "en-US",
    {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    },
  ).format(new Date());

  const brandInitial = settings.siteInfo.title.trim().slice(0, 1).toUpperCase() || "A";

  return (
    <header className="bg-[var(--cms-surface)] text-[var(--cms-text)]">
      {/* Slim dark utility bar */}
      <div
        className={`border-b ${
          mastheadVariant === "minimal"
            ? "border-[var(--cms-border)] bg-[var(--cms-surface-muted)] text-[var(--cms-text-muted)]"
            : "border-white/10 bg-[#0f172a] text-slate-300"
        }`}
      >
        <div className={`mx-auto flex h-10 ${containerClass} items-center justify-between gap-4 px-4 text-xs sm:px-6`}>
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
              aria-hidden="true"
            />
            <time
              suppressHydrationWarning
              className={`shrink-0 font-medium ${
                mastheadVariant === "minimal"
                  ? "text-[var(--cms-text)]"
                  : "text-slate-200"
              }`}
            >
              {formattedDate}
            </time>
            <span
              className="hidden h-3 w-px bg-current opacity-20 lg:inline-block"
              aria-hidden="true"
            />
            <span className="hidden truncate opacity-75 lg:inline">
              {tagline}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <ThemeControls locale={settings.siteInfo.locale} />
          </div>
        </div>
      </div>

      {/* Main brand header */}
      <div
        className={`border-b ${
          mastheadVariant === "broadsheet"
            ? "border-b-2 border-[var(--cms-text)] bg-[var(--cms-surface)]"
            : "border-[var(--cms-border)] bg-[var(--cms-surface)]"
        }`}
      >
        <div className={`mx-auto flex h-20 ${containerClass} items-center justify-between gap-4 px-4 sm:px-6`}>
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label={mobileMenuOpen ? t.closeNav : t.openNav}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)] text-[var(--cms-text)] md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>

            <Link
              to="/"
              className="flex min-w-0 items-center gap-3 transition hover:opacity-90"
            >
              {settings.siteInfo.logoUrl ? (
                <img
                  src={settings.siteInfo.logoUrl}
                  alt={settings.siteInfo.title}
                  className="h-10 w-auto max-w-[180px] object-contain"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--cms-primary)] to-indigo-700 text-lg font-extrabold text-white shadow-xs"
                >
                  {brandInitial}
                </span>
              )}
              <span className="truncate font-display text-xl font-extrabold tracking-[-0.03em] text-[var(--cms-text)] sm:text-2xl lg:text-3xl">
                {settings.siteInfo.title}
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <form
              action="/search"
              method="get"
              className="hidden w-52 items-center md:flex lg:w-64"
            >
              <div className="relative w-full">
                <Search
                  className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--cms-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  name="q"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className={`w-full rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)] py-2 ps-10 ${
                    settings.features.enableSearchShortcut ? "pe-14" : "pe-4"
                  } text-sm text-[var(--cms-text)] placeholder:text-[var(--cms-text-muted)] transition focus:border-[var(--cms-primary)] focus:bg-[var(--cms-surface)] focus:outline-none`}
                />
                {settings.features.enableSearchShortcut && (
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent("cms:open-search"))
                    }
                    aria-label={isArabic ? "فتح البحث السريع" : "Open quick search"}
                    className="absolute top-1/2 end-2 -translate-y-1/2 rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--cms-text-muted)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                  >
                    ⌘K
                  </button>
                )}
              </div>
            </form>

            {settings.features.enableSearchShortcut && (
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new CustomEvent("cms:open-search"))
                }
                aria-label={isArabic ? "بحث سريع" : "Search"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text-muted)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)] md:hidden"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <Link
              to="/saved"
              aria-label={t.saved}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text-muted)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
            >
              <Bookmark className="h-4 w-4" aria-hidden="true" />
              {savedCount > 0 && (
                <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cms-primary)] px-1 text-[10px] font-bold text-white tabular-nums">
                  {savedCount}
                </span>
              )}
            </Link>

            <a
              href={currentPath === "/" ? "#newsletter-cta" : "/#newsletter-cta"}
              className="hidden rounded-full bg-[var(--cms-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 sm:inline-flex"
            >
              {t.subscribe}
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}
