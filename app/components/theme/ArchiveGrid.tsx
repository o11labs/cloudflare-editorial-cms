import { Link } from "react-router";
import type { ArticleSummary } from "~/services/articles.server";
import { ArticleCard } from "~/components/theme/HomepageRenderer";

interface ArchiveGridProps {
  title: string;
  description?: string | null;
  badge?: string;
  items: ArticleSummary[];
  total: number;
  page: number;
  pageSize: number;
  basePath: string;
  locale?: string;
}

export function ArchiveGrid({
  title,
  description,
  badge,
  items,
  total,
  page,
  pageSize,
  basePath,
  locale = "en",
}: ArchiveGridProps) {
  const isArabic = locale.startsWith("ar");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const showLead = page === 1 && items.length >= 2;
  const leadItem = showLead ? items[0] : null;
  const restItems = showLead ? items.slice(1) : items;

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      <header className="mb-10 rounded-[var(--cms-radius)] border border-[var(--cms-border)] border-t-4 border-t-[var(--cms-primary)] bg-[var(--cms-surface)] p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {badge && (
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--cms-primary)]">
              {badge}
            </span>
          )}
          <span className="text-xs font-medium text-[var(--cms-text-muted)] tabular-nums">
            {total} {isArabic ? "مقال" : total === 1 ? "story" : "stories"}
          </span>
        </div>
        <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight text-[var(--cms-text)] sm:text-4xl lg:text-5xl">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--cms-text-muted)] sm:text-base">
            {description}
          </p>
        )}
      </header>

      {items.length > 0 ? (
        <div className="space-y-8">
          {leadItem && (
            <div>
              <ArticleCard article={leadItem} locale={locale} featured />
            </div>
          )}

          {restItems.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {restItems.map((item) => (
                <ArticleCard key={item.id} article={item} locale={locale} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] p-10 text-center text-sm text-[var(--cms-text-muted)]">
          {isArabic
            ? "لا توجد مقالات منشورة في هذا القسم حالياً."
            : "No published articles in this archive yet."}
        </div>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-10 flex items-center justify-center gap-3 text-sm"
        >
          {page > 1 && (
            <Link
              to={`${basePath}?page=${page - 1}`}
              className="rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 font-medium hover:bg-[var(--cms-surface-muted)]"
            >
              {isArabic ? "السابق" : "Previous"}
            </Link>
          )}
          <span className="text-[var(--cms-text-muted)] tabular-nums">
            {page} / {totalPages}
          </span>
          {page < totalPages && (
            <Link
              to={`${basePath}?page=${page + 1}`}
              className="rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 font-medium hover:bg-[var(--cms-surface-muted)]"
            >
              {isArabic ? "التالي" : "Next"}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
