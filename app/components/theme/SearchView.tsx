import { Search } from "lucide-react";
import { Link } from "react-router";
import type { ArticleSummary } from "~/services/articles.server";
import { ArticleCard } from "~/components/theme/HomepageRenderer";

interface SearchViewProps {
  query: string;
  items: ArticleSummary[];
  total: number;
  page?: number;
  pageSize?: number;
  locale?: string;
}

export function SearchView({
  query,
  items,
  total,
  page = 1,
  pageSize = 12,
  locale = "en",
}: SearchViewProps) {
  const isArabic = locale.startsWith("ar");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const encodedQuery = encodeURIComponent(query);

  return (
    <section className="mx-auto max-w-7xl px-4 py-10">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="font-serif text-3xl font-bold sm:text-4xl">
          {isArabic ? "البحث في الأرشيف" : "Search Archive"}
        </h1>
        <form action="/search" method="get" className="mt-5 flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-[var(--cms-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder={
                isArabic
                  ? "ابحث بالكلمات المفتاحية..."
                  : "Search headlines, topics, or keywords..."
              }
              className="w-full rounded-md border border-[var(--cms-border)] bg-[var(--cms-surface)] py-2.5 ps-10 pe-4 text-sm text-[var(--cms-text)] focus:border-[var(--cms-primary)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-[var(--cms-primary)] px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
          >
            {isArabic ? "بحث" : "Search"}
          </button>
        </form>

        {query && (
          <p className="mt-3 text-sm text-[var(--cms-text-muted)]">
            {isArabic
              ? `تم العثور على ${total} نتيجة لـ "${query}"`
              : `Found ${total} result${total === 1 ? "" : "s"} for "${query}"`}
          </p>
        )}
      </div>

      {items.length > 0 ? (
        <>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <ArticleCard key={item.id} article={item} locale={locale} />
            ))}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Search pagination"
              className="mt-10 flex items-center justify-center gap-3 text-sm"
            >
              {page > 1 && (
                <Link
                  to={`/search?q=${encodedQuery}&page=${page - 1}`}
                  className="rounded-md border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 font-medium hover:bg-[var(--cms-surface-muted)]"
                >
                  {isArabic ? "السابق" : "Previous"}
                </Link>
              )}
              <span className="text-[var(--cms-text-muted)]">
                {page} / {totalPages}
              </span>
              {page < totalPages && (
                <Link
                  to={`/search?q=${encodedQuery}&page=${page + 1}`}
                  className="rounded-md border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 font-medium hover:bg-[var(--cms-surface-muted)]"
                >
                  {isArabic ? "التالي" : "Next"}
                </Link>
              )}
            </nav>
          )}
        </>
      ) : (
        query && (
          <div className="mt-12 rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] p-10 text-center text-sm text-[var(--cms-text-muted)]">
            {isArabic
              ? "لم يتم العثور على مقالات مطابقة. جرّب كلمات أخرى."
              : "No matching articles found. Try different keywords."}
          </div>
        )
      )}
    </section>
  );
}
