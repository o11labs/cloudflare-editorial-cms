import { Search } from "lucide-react";
import { Link } from "react-router";
import type { Category, MenuItem } from "~/db/schema";
import {
  getPublicTranslations,
  localizeCategoryName,
  localizeMenuLabel,
} from "~/lib/i18n";

interface CategoryNavProps {
  headerMenu: MenuItem[];
  categories: Category[];
  currentPath?: string;
  activeCategorySlug?: string;
  mobileOpen?: boolean;
  locale?: string;
  siteTitle?: string;
}

export function CategoryNav({
  headerMenu,
  categories,
  currentPath = "/",
  activeCategorySlug,
  mobileOpen = false,
  locale = "en",
}: CategoryNavProps) {
  const t = getPublicTranslations(locale);
  const expectedCatHref = activeCategorySlug
    ? `/category/${activeCategorySlug}`
    : null;

  const navItems =
    headerMenu.length > 0
      ? headerMenu.map((item) => ({
          key: `menu-${item.id}`,
          label: localizeMenuLabel(item.label, locale),
          href: item.urlOrRef,
          target: item.target,
        }))
      : [
          {
            key: "home",
            label: t.home,
            href: "/",
            target: "_self",
          },
          ...categories
            .filter((c) => c.showInNav)
            .map((c) => ({
              key: `cat-${c.id}`,
              label: localizeCategoryName(c.name, locale, c.slug),
              href: `/category/${c.slug}`,
              target: "_self",
            })),
        ];

  return (
    <nav
      aria-label="Primary Navigation"
      className="sticky top-0 z-30 border-b border-[var(--cms-border)] bg-[var(--cms-surface)]/85 backdrop-blur-xl"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="no-scrollbar hidden items-center gap-1.5 overflow-x-auto py-2.5 md:flex">
          {navItems.map((item) => {
            const isActive =
              item.href === "/"
                ? currentPath === "/"
                : currentPath.startsWith(item.href) ||
                  (expectedCatHref !== null && item.href === expectedCatHref);

            return item.target === "_blank" ? (
              <a
                key={item.key}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-semibold text-[var(--cms-text-muted)] transition hover:bg-[var(--cms-surface-muted)] hover:text-[var(--cms-text)]"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.key}
                to={item.href}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition ${
                  isActive
                    ? "bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
                    : "text-[var(--cms-text-muted)] hover:bg-[var(--cms-surface-muted)] hover:text-[var(--cms-text)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {mobileOpen && (
          <div className="space-y-3 py-4 md:hidden">
            <form action="/search" method="get" className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--cms-text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                placeholder={t.searchStoriesPlaceholder}
                className="w-full rounded-xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)] py-2.5 ps-10 pe-4 text-sm text-[var(--cms-text)] focus:border-[var(--cms-primary)] focus:bg-[var(--cms-surface)] focus:outline-none"
              />
            </form>
            <div className="grid grid-cols-2 gap-1.5">
              {navItems.map((item) => {
                const isActive =
                  item.href === "/"
                    ? currentPath === "/"
                    : currentPath.startsWith(item.href);

                return item.target === "_blank" ? (
                  <a
                    key={item.key}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg px-3 py-2 text-sm font-semibold text-[var(--cms-text)] hover:bg-[var(--cms-surface-muted)]"
                  >
                    {item.label}
                  </a>
                ) : (
                  <Link
                    key={item.key}
                    to={item.href}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                      isActive
                        ? "bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
                        : "text-[var(--cms-text)] hover:bg-[var(--cms-surface-muted)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
