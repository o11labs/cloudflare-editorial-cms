import { Zap } from "lucide-react";
import { Link } from "react-router";
import {
  filterArticlesByEdition,
  getPublicTranslations,
  localizeBlockTitle,
} from "~/lib/i18n";
import type { ArticleSummary } from "~/services/articles.server";

interface BreakingTickerProps {
  articles: ArticleSummary[];
  title?: string | null;
  locale?: string;
}

export function BreakingTicker({
  articles,
  title,
  locale = "en",
}: BreakingTickerProps) {
  const editionArticles = filterArticlesByEdition(articles, locale);
  if (editionArticles.length === 0) return null;

  const t = getPublicTranslations(locale);
  const label = localizeBlockTitle(title, locale, t.breaking);

  return (
    <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3.5 py-2 shadow-xs">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cms-accent)] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white uppercase">
          <Zap className="h-3 w-3 fill-current" aria-hidden="true" />
          {label}
        </span>

        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-5 overflow-x-auto whitespace-nowrap text-xs sm:text-[13px]">
          {editionArticles.map((article, index) => (
            <div key={article.id} className="flex shrink-0 items-center gap-5">
              {index > 0 && (
                <span className="h-1 w-1 rounded-full bg-[var(--cms-border)]" aria-hidden="true" />
              )}
              <Link
                to={`/article/${article.slug}`}
                className="font-semibold text-[var(--cms-text)] transition hover:text-[var(--cms-primary)]"
              >
                {article.title}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
