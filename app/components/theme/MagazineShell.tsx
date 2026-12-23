import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import type { Category, MenuItem } from "~/db/schema";
import { CategoryNav } from "~/components/theme/CategoryNav";
import { CommandSearchModal } from "~/components/theme/CommandSearchModal";
import { Masthead } from "~/components/theme/Masthead";
import {
  isSafeCssColor,
  type NormalizedSiteSettings,
} from "~/components/theme/ThemeTokens";
import {
  getPublicTranslations,
  localizeCategoryName,
  localizeMenuLabel,
  localizeTagline,
} from "~/lib/i18n";
import { getTheme } from "~/themes/registry";

interface MagazineShellProps {
  settings: NormalizedSiteSettings;
  categories: Category[];
  headerMenu: MenuItem[];
  footerMenu: MenuItem[];
  socialMenu: MenuItem[];
  currentPath?: string;
  activeCategorySlug?: string;
  searchQuery?: string;
  children: ReactNode;
}

export function MagazineShell({
  settings,
  categories,
  headerMenu,
  footerMenu,
  socialMenu,
  currentPath = "/",
  activeCategorySlug,
  searchQuery = "",
  children,
}: MagazineShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const locale = settings.siteInfo.locale;
  const t = getPublicTranslations(locale);
  const tagline = localizeTagline(settings.siteInfo.tagline, locale);
  const brandInitial =
    settings.siteInfo.title.trim().slice(0, 1).toUpperCase() || "A";
  const activeTheme = getTheme(settings.theme.activeTheme);
  const { containerClass, footerVariant } = activeTheme.layout;
  const isLightFooter = footerVariant === "light";

  const configuredSocialLinks = [
    settings.social.twitter ? { label: "X", url: settings.social.twitter } : null,
    settings.social.youtube
      ? { label: "YouTube", url: settings.social.youtube }
      : null,
    settings.social.instagram
      ? { label: "Instagram", url: settings.social.instagram }
      : null,
    settings.social.facebook
      ? { label: "Facebook", url: settings.social.facebook }
      : null,
    settings.social.linkedin
      ? { label: "LinkedIn", url: settings.social.linkedin }
      : null,
    settings.social.telegram
      ? { label: "Telegram", url: settings.social.telegram }
      : null,
  ].filter((item): item is { label: string; url: string } => Boolean(item));

  const announcementClass =
    settings.announcement.tone === "breaking"
      ? "bg-rose-600 text-white"
      : settings.announcement.tone === "promo"
        ? "bg-amber-400 text-slate-950"
        : "bg-[var(--cms-primary)] text-white";

  const themeStyle = {
    ...(isSafeCssColor(settings.theme.primaryColor)
      ? { ["--cms-primary" as string]: settings.theme.primaryColor }
      : {}),
    ...(isSafeCssColor(settings.theme.accentColor)
      ? { ["--cms-accent" as string]: settings.theme.accentColor }
      : {}),
  } as CSSProperties;

  return (
    <div
      dir={settings.siteInfo.direction}
      data-theme-preset={settings.theme.activeTheme}
      className="flex min-h-screen flex-col bg-[var(--cms-bg)] text-[var(--cms-text)]"
      style={themeStyle}
    >
      {settings.announcement.enabled && settings.announcement.text.trim() && (
        <div className={`px-4 py-2 text-center text-xs font-semibold ${announcementClass}`}>
          {settings.announcement.linkUrl ? (
            <a
              href={settings.announcement.linkUrl}
              className="underline-offset-2 hover:underline"
            >
              {settings.announcement.text}
            </a>
          ) : (
            <span>{settings.announcement.text}</span>
          )}
        </div>
      )}

      <Masthead
        settings={settings}
        socialMenu={socialMenu}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
        searchQuery={searchQuery}
        currentPath={currentPath}
      />

      <CategoryNav
        headerMenu={headerMenu}
        categories={categories}
        currentPath={currentPath}
        activeCategorySlug={activeCategorySlug}
        mobileOpen={mobileMenuOpen}
        locale={locale}
        siteTitle={settings.siteInfo.title}
      />

      <main className="flex-1">{children}</main>

      <footer
        className={`mt-20 border-t ${
          isLightFooter
            ? "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text-muted)]"
            : footerVariant === "ink"
              ? "border-slate-900 bg-[#090d16] text-slate-300"
              : "border-slate-800 bg-[#0b1120] text-slate-300"
        }`}
      >
        <div className={`mx-auto grid ${containerClass} gap-10 px-4 py-14 sm:px-6 md:grid-cols-12`}>
          <div className="md:col-span-5">
            <Link to="/" className="inline-flex items-center gap-3">
              {settings.siteInfo.logoUrl ? (
                <img
                  src={settings.siteInfo.logoUrl}
                  alt={settings.siteInfo.title}
                  className="h-9 w-auto max-w-[160px] object-contain"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-extrabold text-white"
                >
                  {brandInitial}
                </span>
              )}
              <span
                className={`font-display text-2xl font-extrabold tracking-tight ${
                  isLightFooter ? "text-[var(--cms-text)]" : "text-white"
                }`}
              >
                {settings.siteInfo.title}
              </span>
            </Link>

            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
              {tagline}
            </p>

            {settings.siteInfo.contactEmail && (
              <p className="mt-2 text-xs text-slate-400">
                <a
                  href={`mailto:${settings.siteInfo.contactEmail}`}
                  className="hover:text-white hover:underline"
                >
                  {settings.siteInfo.contactEmail}
                </a>
              </p>
            )}

            {(socialMenu.length > 0 || configuredSocialLinks.length > 0) && (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {socialMenu.map((item) => (
                  <a
                    key={item.id}
                    href={item.urlOrRef}
                    target={item.target}
                    rel={
                      item.target === "_blank"
                        ? "noopener noreferrer"
                        : undefined
                    }
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                  >
                    {item.label}
                  </a>
                ))}
                {socialMenu.length === 0 &&
                  configuredSocialLinks.map((item) => (
                    <a
                      key={item.label}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                    >
                      {item.label}
                    </a>
                  ))}
              </div>
            )}
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
              {t.sections}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {categories.slice(0, 6).map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/category/${cat.slug}`}
                    className="inline-flex items-center gap-2 text-slate-300 transition hover:text-white"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: cat.color || "#3b82f6" }}
                      aria-hidden="true"
                    />
                    <span>{localizeCategoryName(cat.name, locale, cat.slug)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-xs font-bold tracking-wider text-slate-400 uppercase">
              {t.publication}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {footerMenu.map((item) => (
                <li key={item.id}>
                  {item.target === "_blank" ? (
                    <a
                      href={item.urlOrRef}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-300 transition hover:text-white"
                    >
                      {localizeMenuLabel(item.label, locale)}
                    </a>
                  ) : (
                    <Link
                      to={item.urlOrRef}
                      className="text-slate-300 transition hover:text-white"
                    >
                      {localizeMenuLabel(item.label, locale)}
                    </Link>
                  )}
                </li>
              ))}
              <li>
                <a
                  href="/rss.xml"
                  className="text-slate-300 transition hover:text-white"
                >
                  {t.rssFeed}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div
          suppressHydrationWarning
          className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-400"
        >
          {settings.siteInfo.copyrightText.trim() ||
            t.poweredBy(settings.siteInfo.title, new Date().getUTCFullYear())}
        </div>
      </footer>

      {settings.features.enableSearchShortcut && (
        <CommandSearchModal locale={locale} />
      )}
    </div>
  );
}
