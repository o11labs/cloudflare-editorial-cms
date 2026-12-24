import { ArrowUpRight, Clock, Mail, Play, Quote, Sparkles, TrendingUp, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { Category, HomepageBlock } from "~/db/schema";
import type { ArticleSummary } from "~/services/articles.server";
import { BreakingTicker } from "~/components/theme/BreakingTicker";
import { ReaderPollCard } from "~/components/theme/ReaderPollCard";
import type { NormalizedSiteSettings } from "~/components/theme/ThemeTokens";
import {
  filterArticlesByEdition,
  getPublicTranslations,
  localizeBlockTitle,
  localizeCategoryName,
  localizeTagline,
} from "~/lib/i18n";

export interface HomepageAuthorSummary {
  id: number;
  name: string;
  slug: string;
  bio: string | null;
  role: string;
}

export interface HomepageDataPayload {
  blocks: HomepageBlock[];
  breakingArticles: ArticleSummary[];
  featuredArticles: ArticleSummary[];
  latestArticles: ArticleSummary[];
  videoArticles: ArticleSummary[];
  categoryArticles: Record<string, ArticleSummary[]>;
  authors?: HomepageAuthorSummary[];
}

export function formatShortDate(
  date: Date | string | null | undefined,
  locale = "en",
): string {
  if (!date) return "";
  const parsed = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(locale.startsWith("ar") ? "ar-EG" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

const COVER_FALLBACKS = [
  "/images/covers/newsroom.jpg",
  "/images/covers/technology.jpg",
  "/images/covers/world.jpg",
  "/images/covers/culture.jpg",
  "/images/covers/sports.jpg",
  "/images/covers/video.jpg",
] as const;

export function resolveArticleCoverUrl(article: ArticleSummary): string {
  if (article.coverMedia?.url) return article.coverMedia.url;
  return COVER_FALLBACKS[article.id % COVER_FALLBACKS.length];
}

function getAuthorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "E";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

function AuthorMeta({
  article,
  locale,
  inverted = false,
  showReadTime = false,
}: {
  article: ArticleSummary;
  locale: string;
  inverted?: boolean;
  showReadTime?: boolean;
}) {
  const t = getPublicTranslations(locale);
  const authorName = article.author?.name ?? t.editorialDesk;
  const initials = getAuthorInitials(authorName);

  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-xs ${
        inverted ? "text-slate-300" : "text-[var(--cms-text-muted)]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
          inverted
            ? "bg-white/20 text-white"
            : "bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
        }`}
      >
        {initials}
      </span>
      {article.author ? (
        <Link
          to={`/author/${article.author.slug}`}
          className={`font-semibold capitalize hover:underline ${
            inverted ? "text-white" : "text-[var(--cms-text)]"
          }`}
        >
          {authorName}
        </Link>
      ) : (
        <span
          className={`font-semibold ${
            inverted ? "text-white" : "text-[var(--cms-text)]"
          }`}
        >
          {authorName}
        </span>
      )}
      <span aria-hidden="true" className="opacity-50">
        ·
      </span>
      <time>{formatShortDate(article.publishedAt, locale)}</time>
      {showReadTime && (
        <>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {t.minShort(article.readingTimeMin)}
          </span>
        </>
      )}
    </div>
  );
}

export function ArticleCard({
  article,
  locale = "en",
  featured = false,
  horizontal = false,
}: {
  article: ArticleSummary;
  locale?: string;
  featured?: boolean;
  horizontal?: boolean;
}) {
  const category = article.primaryCategory;
  const localizedCategory = category
    ? localizeCategoryName(category.name, locale, category.slug)
    : null;
  const coverUrl = resolveArticleCoverUrl(article);
  const t = getPublicTranslations(locale);

  if (featured) {
    return (
      <article className="group relative flex min-h-[400px] flex-col justify-end overflow-hidden rounded-2xl bg-[#0f172a] shadow-md lg:min-h-[470px]">
        <Link
          to={`/article/${article.slug}`}
          className="absolute inset-0 block"
          aria-label={article.title}
        >
          <img
            src={coverUrl}
            alt={article.coverMedia?.altText ?? article.title}
            className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/10" />
        </Link>

        <div className="relative z-10 p-6 sm:p-8 lg:p-9">
          <div className="mb-3 flex flex-wrap items-center gap-2.5">
            {category && localizedCategory && (
              <Link
                to={`/category/${category.slug}`}
                className="rounded-full bg-[var(--cms-primary)] px-3 py-1 text-[11px] font-bold tracking-wide text-white shadow-xs transition hover:opacity-90"
              >
                {localizedCategory}
              </Link>
            )}
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {t.minRead(article.readingTimeMin)}
            </span>
          </div>

          <h1
            dir="auto"
            className="font-display text-2xl font-extrabold leading-[1.15] tracking-[-0.025em] text-white sm:text-3xl lg:text-4xl"
          >
            <Link
              to={`/article/${article.slug}`}
              className="decoration-white/40 underline-offset-4 group-hover:underline"
            >
              {article.title}
            </Link>
          </h1>

          {article.excerpt && (
            <p
              dir="auto"
              className="mt-3 line-clamp-2 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base"
            >
              {article.excerpt}
            </p>
          )}

          <div className="mt-5">
            <AuthorMeta article={article} locale={locale} inverted />
          </div>
        </div>
      </article>
    );
  }

  if (horizontal) {
    return (
      <article className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] shadow-xs transition duration-300 hover:border-[var(--cms-primary)]/40 hover:shadow-md sm:flex-row">
        <Link
          to={`/article/${article.slug}`}
          className="relative block aspect-[16/10] w-full shrink-0 overflow-hidden bg-[var(--cms-surface-muted)] sm:aspect-auto sm:w-56 md:w-64"
        >
          <img
            src={coverUrl}
            alt={article.coverMedia?.altText ?? article.title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
            loading="lazy"
          />
          {category && localizedCategory && (
            <span className="absolute top-3 start-3 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
              {localizedCategory}
            </span>
          )}
          {article.videoUrl && (
            <span className="absolute bottom-3 start-3 inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              {t.video}
            </span>
          )}
        </Link>

        <div className="flex flex-1 flex-col justify-between p-5">
          <div>
            <h3
              dir="auto"
              className="font-display text-xl font-bold leading-snug tracking-[-0.015em] text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)]"
            >
              <Link to={`/article/${article.slug}`}>{article.title}</Link>
            </h3>
            {article.excerpt && (
              <p
                dir="auto"
                className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--cms-text-muted)]"
              >
                {article.excerpt}
              </p>
            )}
          </div>

          <div className="mt-4 border-t border-[var(--cms-border)] pt-3">
            <AuthorMeta article={article} locale={locale} showReadTime />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] shadow-xs transition duration-300 hover:-translate-y-0.5 hover:border-[var(--cms-primary)]/40 hover:shadow-md">
      <Link
        to={`/article/${article.slug}`}
        className="relative block aspect-[16/10] overflow-hidden bg-[var(--cms-surface-muted)]"
      >
        <img
          src={coverUrl}
          alt={article.coverMedia?.altText ?? article.title}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          loading="lazy"
        />
        {category && localizedCategory && (
          <span className="absolute top-3 start-3 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
            {localizedCategory}
          </span>
        )}
        {article.videoUrl && (
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1 rounded-full bg-black/80 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
            {t.video}
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <h3
            dir="auto"
            className="font-display text-lg font-bold leading-snug tracking-[-0.015em] text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)]"
          >
            <Link to={`/article/${article.slug}`}>{article.title}</Link>
          </h3>

          {article.excerpt && (
            <p
              dir="auto"
              className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--cms-text-muted)]"
            >
              {article.excerpt}
            </p>
          )}
        </div>

        <div className="mt-4 border-t border-[var(--cms-border)] pt-3">
          <AuthorMeta article={article} locale={locale} showReadTime />
        </div>
      </div>
    </article>
  );
}

function BentoSubCard({
  article,
  locale,
}: {
  article: ArticleSummary;
  locale: string;
}) {
  const category = article.primaryCategory;
  const localizedCategory = category
    ? localizeCategoryName(category.name, locale, category.slug)
    : null;

  return (
    <article className="group flex flex-1 items-center gap-4 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-3.5 shadow-xs transition duration-300 hover:border-[var(--cms-primary)]/40 hover:shadow-md">
      <Link
        to={`/article/${article.slug}`}
        className="relative aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-xl bg-[var(--cms-surface-muted)] sm:w-36"
      >
        <img
          src={resolveArticleCoverUrl(article)}
          alt={article.coverMedia?.altText ?? article.title}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.05]"
          loading="lazy"
        />
      </Link>

      <div className="min-w-0 flex-1">
        {category && localizedCategory && (
          <Link
            to={`/category/${category.slug}`}
            className="text-[11px] font-bold tracking-wide text-[var(--cms-primary)] hover:underline"
          >
            {localizedCategory}
          </Link>
        )}
        <h3
          dir="auto"
          className="mt-1 line-clamp-2 font-display text-[15px] font-bold leading-snug tracking-[-0.01em] text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)] sm:text-base"
        >
          <Link to={`/article/${article.slug}`}>{article.title}</Link>
        </h3>
        <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--cms-text-muted)]">
          <time>{formatShortDate(article.publishedAt, locale)}</time>
        </div>
      </div>
    </article>
  );
}

function parseBlockConfig(configJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(configJson);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function SectionHeading({
  title,
  actionHref,
  actionLabel,
  dark = false,
}: {
  title: string;
  actionHref?: string;
  actionLabel?: string;
  dark?: boolean;
}) {
  return (
    <div className="mb-6 flex items-center gap-3.5">
      <span
        aria-hidden="true"
        className={`h-6 w-1.5 shrink-0 rounded-full ${
          dark ? "bg-blue-400" : "bg-[var(--cms-primary)]"
        }`}
      />
      <h2
        className={`shrink-0 font-display text-xl font-extrabold tracking-[-0.025em] sm:text-2xl ${
          dark ? "text-white" : "text-[var(--cms-text)]"
        }`}
      >
        {title}
      </h2>
      <div
        className={`h-px flex-1 ${dark ? "bg-white/10" : "bg-[var(--cms-border)]"}`}
        aria-hidden="true"
      />
      {actionHref && actionLabel && (
        <Link
          to={actionHref}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
            dark
              ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 hover:text-white"
              : "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] hover:border-[var(--cms-primary)]/50 hover:text-[var(--cms-primary)]"
          }`}
        >
          <span>{actionLabel}</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function NewsletterBlock({
  title,
  subtitle,
  locale,
}: {
  title: string;
  subtitle: string;
  locale: string;
}) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );
  const t = getPublicTranslations(locale);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("loading");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.ok) {
        setStatus("done");
        setEmail("");
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  }

  return (
    <section
      id="newsletter-cta"
      className="rounded-3xl border border-[var(--cms-border)] bg-gradient-to-br from-[var(--cms-surface)] via-[var(--cms-surface)] to-[var(--cms-surface-muted)] p-6 shadow-sm sm:p-10"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl text-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cms-primary)]/10 px-3 py-1 text-xs font-semibold text-[var(--cms-primary)]">
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            {t.morningBriefing}
          </span>
          <h2 className="mt-3 font-display text-2xl font-extrabold tracking-[-0.025em] text-[var(--cms-text)] sm:text-3xl">
            {title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--cms-text-muted)]">
            {subtitle}
          </p>
        </div>

        <div className="w-full lg:max-w-md">
          <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              className="flex-1 rounded-xl border border-[var(--cms-border)] bg-[var(--cms-bg)] px-4 py-3 text-sm text-[var(--cms-text)] placeholder:text-[var(--cms-text-muted)] focus:border-[var(--cms-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={status === "loading"}
              className="shrink-0 rounded-xl bg-[var(--cms-primary)] px-6 py-3 text-sm font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50"
            >
              {status === "loading" ? t.subscribing : t.subscribe}
            </button>
          </form>
          {status === "done" && (
            <p className="mt-2.5 text-xs font-medium text-emerald-600">
              {t.subscribed}
            </p>
          )}
          {status === "error" && (
            <p className="mt-2.5 text-xs font-medium text-rose-600">
              {t.subscribeError}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export function HomepageRenderer({
  data,
  settings,
  categories = [],
}: {
  data: HomepageDataPayload;
  settings: NormalizedSiteSettings;
  categories?: Category[];
}) {
  const locale = settings.siteInfo.locale;
  const t = getPublicTranslations(locale);
  const shownIds = new Set<number>();

  const editionLatest = filterArticlesByEdition(data.latestArticles, locale);
  const editionFeatured = filterArticlesByEdition(data.featuredArticles, locale);
  const editionVideos = filterArticlesByEdition(data.videoArticles, locale);

  const resolveBlockArticles = (
    config: Record<string, unknown>,
    fallbackLimit: number,
    preferFeatured = false,
  ) => {
    const catSlug =
      typeof config.categorySlug === "string" ? config.categorySlug.trim() : "";
    const limit = Number(config.limit ?? fallbackLimit) || fallbackLimit;
    const blockLocale = catSlug === "arabic" ? "ar" : locale;
    const pool = catSlug
      ? filterArticlesByEdition(data.categoryArticles[catSlug] ?? [], blockLocale)
      : preferFeatured && editionFeatured.length > 0
        ? editionFeatured
        : editionLatest;
    const items = pool.slice(0, limit);
    const catMeta = catSlug ? categories.find((c) => c.slug === catSlug) : undefined;
    return { catSlug, blockLocale, items, catMeta };
  };

  if (data.blocks.length === 0 && data.latestArticles.length === 0) {
    return (
      <section className="mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]">
          <Sparkles className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {settings.siteInfo.title}
        </h1>
        <p className="mt-2.5 text-[var(--cms-text-muted)]">
          {localizeTagline(settings.siteInfo.tagline, locale)}
        </p>
      </section>
    );
  }

  return (
    <div className="pb-12">
      {data.blocks.map((block) => {
        const config = parseBlockConfig(block.configJson);

        if (block.type === "breaking_bar") {
          return (
            <BreakingTicker
              key={block.id}
              articles={data.breakingArticles}
              title={block.title}
              locale={locale}
            />
          );
        }

        if (block.type === "hero_spotlight") {
          const lead = editionFeatured[0] ?? editionLatest[0];
          if (!lead) return null;

          const railCandidates: ArticleSummary[] = [];
          const seenRail = new Set<number>([lead.id]);
          for (const item of [...editionFeatured, ...editionLatest]) {
            if (!seenRail.has(item.id)) {
              seenRail.add(item.id);
              railCandidates.push(item);
            }
            if (railCandidates.length >= 3) break;
          }

          shownIds.add(lead.id);
          for (const s of railCandidates) shownIds.add(s.id);

          return (
            <section
              key={block.id}
              className="mx-auto mt-6 max-w-7xl px-4 sm:px-6"
            >
              {block.title && (
                <SectionHeading
                  title={localizeBlockTitle(block.title, locale, t.topDispatches)}
                />
              )}
              <div className="grid gap-6 lg:grid-cols-12">
                <div
                  className={
                    railCandidates.length > 0 ? "lg:col-span-7" : "lg:col-span-12"
                  }
                >
                  <ArticleCard article={lead} locale={locale} featured />
                </div>

                {railCandidates.length > 0 && (
                  <div className="flex flex-col gap-4 lg:col-span-5">
                    {railCandidates.map((item) => (
                      <BentoSubCard key={item.id} article={item} locale={locale} />
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        }

        if (block.type === "category_grid") {
          const catSlug =
            typeof config.categorySlug === "string" ? config.categorySlug : "";
          const isArabicSection = catSlug === "arabic";
          const blockLocale = isArabicSection ? "ar" : locale;
          const blockT = isArabicSection ? getPublicTranslations("ar") : t;
          const rawCatItems = data.categoryArticles[catSlug] ?? [];
          const editionCatItems = filterArticlesByEdition(rawCatItems, blockLocale);
          if (editionCatItems.length === 0) return null;

          const fresh = editionCatItems.filter((a) => !shownIds.has(a.id));
          const items = fresh.length >= 2 ? fresh : editionCatItems;
          for (const it of items) shownIds.add(it.id);

          const headingTitle = isArabicSection
            ? "القسم العربي"
            : localizeBlockTitle(block.title, locale, catSlug);

          return (
            <section
              key={block.id}
              dir={isArabicSection ? "rtl" : undefined}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={headingTitle}
                actionHref={catSlug ? `/category/${catSlug}` : undefined}
                actionLabel={blockT.viewAll}
              />

              {items.length >= 3 ? (
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-6">
                    <ArticleCard article={items[0]!} locale={blockLocale} />
                  </div>
                  <div className="flex flex-col gap-4 lg:col-span-6">
                    {items.slice(1, 4).map((item) => (
                      <BentoSubCard key={item.id} article={item} locale={blockLocale} />
                    ))}
                  </div>
                </div>
              ) : items.length === 2 ? (
                <div className="grid gap-6 sm:grid-cols-2">
                  {items.map((item) => (
                    <ArticleCard key={item.id} article={item} locale={blockLocale} />
                  ))}
                </div>
              ) : (
                <ArticleCard article={items[0]!} locale={blockLocale} horizontal />
              )}
            </section>
          );
        }

        if (block.type === "video_strip") {
          if (editionVideos.length === 0) return null;
          for (const v of editionVideos) shownIds.add(v.id);

          const headingTitle = localizeBlockTitle(
            block.title,
            locale,
            t.videoReports,
          );

          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <div className="rounded-3xl bg-[#0b1120] p-6 text-white shadow-xl ring-1 ring-white/10 sm:p-10">
                <SectionHeading
                  title={headingTitle}
                  actionHref="/videos"
                  actionLabel={t.allVideos}
                  dark
                />

                {editionVideos.length === 1 ? (
                  (() => {
                    const video = editionVideos[0]!;
                    return (
                      <Link
                        to={`/article/${video.slug}`}
                        className="group grid items-center gap-8 lg:grid-cols-12"
                      >
                        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-slate-900 lg:col-span-7">
                          <img
                            src={resolveArticleCoverUrl(video)}
                            alt={video.coverMedia?.altText ?? video.title}
                            className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-[1.03] group-hover:opacity-100"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/25 transition group-hover:bg-slate-950/10">
                            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-xl backdrop-blur-md transition group-hover:scale-110">
                              <Play
                                className="ms-1 h-6 w-6 fill-current"
                                aria-hidden="true"
                              />
                            </span>
                          </div>
                        </div>

                        <div className="lg:col-span-5">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-300">
                            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            {t.featuredVideo}
                          </span>
                          <h3
                            dir="auto"
                            className="mt-4 font-display text-2xl font-extrabold leading-tight tracking-[-0.02em] text-white transition group-hover:text-blue-300 sm:text-3xl"
                          >
                            {video.title}
                          </h3>
                          {video.excerpt && (
                            <p
                              dir="auto"
                              className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base"
                            >
                              {video.excerpt}
                            </p>
                          )}
                          <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-slate-950 transition group-hover:bg-blue-400 group-hover:text-white">
                            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            <span>{t.watchReport}</span>
                          </div>
                        </div>
                      </Link>
                    );
                  })()
                ) : (
                  <div
                    className={`grid gap-6 ${
                      editionVideos.length === 2
                        ? "sm:grid-cols-2"
                        : editionVideos.length === 3
                          ? "sm:grid-cols-2 lg:grid-cols-3"
                          : "sm:grid-cols-2 lg:grid-cols-4"
                    }`}
                  >
                    {editionVideos.map((video) => (
                      <Link
                        key={video.id}
                        to={`/article/${video.slug}`}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition hover:border-blue-400/50 hover:bg-white/10"
                      >
                        <div className="relative aspect-[16/9] overflow-hidden bg-slate-900">
                          <img
                            src={resolveArticleCoverUrl(video)}
                            alt={video.coverMedia?.altText ?? video.title}
                            className="h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-[1.04] group-hover:opacity-100"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/25 transition group-hover:bg-slate-950/10">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-lg transition group-hover:scale-110">
                              <Play
                                className="ms-0.5 h-5 w-5 fill-current"
                                aria-hidden="true"
                              />
                            </span>
                          </div>
                        </div>
                        <div className="p-4">
                          <h3
                            dir="auto"
                            className="font-display text-lg font-bold leading-snug text-white transition group-hover:text-blue-300"
                          >
                            {video.title}
                          </h3>
                          {video.excerpt && (
                            <p
                              dir="auto"
                              className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400"
                            >
                              {video.excerpt}
                            </p>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        }

        if (block.type === "photo_gallery") {
          const items = editionLatest.slice(0, 4);
          if (items.length === 0) return null;
          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(block.title, locale, t.photoGallery)}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-2">
                {items.map((item, idx) => (
                  <Link
                    key={item.id}
                    to={`/article/${item.slug}`}
                    className={`group relative overflow-hidden rounded-2xl bg-slate-900 shadow-xs ${
                      idx === 0
                        ? "aspect-[16/10] sm:col-span-2 lg:col-span-2 lg:row-span-2 lg:aspect-auto lg:min-h-[380px]"
                        : "aspect-[4/3]"
                    }`}
                  >
                    <img
                      src={resolveArticleCoverUrl(item)}
                      alt={item.title}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 flex items-end bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent p-4 sm:p-5">
                      <span
                        dir="auto"
                        className={`font-display font-bold leading-snug text-white ${
                          idx === 0 ? "text-xl sm:text-2xl" : "text-sm"
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "latest_stream") {
          const rawLimit =
            typeof config.limit === "number" && Number.isFinite(config.limit)
              ? config.limit
              : typeof config.limit === "string"
                ? Number.parseInt(config.limit, 10)
                : undefined;
          const limit =
            rawLimit && Number.isFinite(rawLimit) && rawLimit > 0
              ? Math.floor(rawLimit)
              : undefined;

          const fresh = editionLatest.filter((a) => !shownIds.has(a.id));
          const pool = fresh.length >= 3 ? fresh : editionLatest;
          const items = limit ? pool.slice(0, limit) : pool;

          const headingTitle = localizeBlockTitle(
            block.title,
            locale,
            t.latestStories,
          );

          // Compact 2-col layout when limited to <= 2 items (preserves unit test expectations)
          if (items.length <= 2) {
            return (
              <section
                key={block.id}
                className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
              >
                <SectionHeading title={headingTitle} />
                <div className="grid gap-6 sm:grid-cols-2">
                  {items.map((item) => (
                    <ArticleCard key={item.id} article={item} locale={locale} />
                  ))}
                </div>
              </section>
            );
          }

          const hasOddCount = items.length % 2 === 1;
          const trendingItems = [...editionLatest]
            .sort((a, b) => (b.viewCount ?? 0) - (a.viewCount ?? 0))
            .slice(0, 4);

          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading title={headingTitle} />
              <div className="grid gap-8 lg:grid-cols-12">
                {/* Main Feed */}
                <div className="grid gap-6 sm:grid-cols-2 lg:col-span-8">
                  {items.map((item, idx) =>
                    hasOddCount && idx === 0 ? (
                      <div key={item.id} className="sm:col-span-2">
                        <ArticleCard
                          article={item}
                          locale={locale}
                          horizontal
                        />
                      </div>
                    ) : (
                      <ArticleCard
                        key={item.id}
                        article={item}
                        locale={locale}
                      />
                    ),
                  )}
                </div>

                {/* Sticky Editorial Sidebar (never uses <article>) */}
                <aside className="lg:col-span-4">
                  <div className="sticky top-20 space-y-6">
                    <div className="rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs">
                      <div className="mb-4 flex items-center gap-2 border-b border-[var(--cms-border)] pb-3">
                        <TrendingUp
                          className="h-4 w-4 text-[var(--cms-primary)]"
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-extrabold tracking-tight text-[var(--cms-text)]">
                          {t.trendingNow}
                        </h3>
                      </div>
                      <ol className="divide-y divide-[var(--cms-border)]">
                        {trendingItems.map((story, idx) => (
                          <li key={story.id} className="py-3.5 first:pt-0 last:pb-0">
                            <div className="flex items-start gap-3">
                              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--cms-surface-muted)] font-display text-xs font-extrabold text-[var(--cms-primary)] tabular-nums">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <div className="min-w-0 flex-1">
                                <Link
                                  to={`/article/${story.slug}`}
                                  dir="auto"
                                  className="block font-display text-sm font-bold leading-snug text-[var(--cms-text)] transition hover:text-[var(--cms-primary)]"
                                >
                                  {story.title}
                                </Link>
                                {story.primaryCategory && (
                                  <span className="mt-1 block text-[11px] font-medium text-[var(--cms-text-muted)]">
                                    {localizeCategoryName(
                                      story.primaryCategory.name,
                                      locale,
                                      story.primaryCategory.slug,
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {categories.length > 0 && (
                      <div className="rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs">
                        <div className="mb-3 flex items-center justify-between border-b border-[var(--cms-border)] pb-2.5">
                          <h3 className="font-display text-sm font-extrabold tracking-tight text-[var(--cms-text)]">
                            {t.exploreTopics}
                          </h3>
                          <span className="text-[11px] font-semibold text-[var(--cms-text-muted)]">
                            {categories.length}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {categories.map((cat) => (
                            <Link
                              key={cat.id}
                              to={`/category/${cat.slug}`}
                              className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--cms-border)]/70 bg-[var(--cms-surface-muted)]/55 px-3.5 py-2.5 text-[13px] font-semibold text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:bg-[var(--cms-surface)] hover:text-[var(--cms-primary)] hover:shadow-xs"
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className="h-3.5 w-1 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor: cat.color || "#2563eb",
                                  }}
                                  aria-hidden="true"
                                />
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor: cat.color || "#2563eb",
                                  }}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {localizeCategoryName(
                                    cat.name,
                                    locale,
                                    cat.slug,
                                  )}
                                </span>
                              </span>
                              <ArrowUpRight
                                className="h-3.5 w-3.5 shrink-0 text-[var(--cms-text-muted)] opacity-60 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--cms-primary)] group-hover:opacity-100"
                                aria-hidden="true"
                              />
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            </section>
          );
        }

        if (block.type === "ad_slot") {
          if (!settings.monetization.enabled) return null;
          const clientId = settings.monetization.adsenseClientId.trim();
          const slotId =
            (typeof config.slotId === "string" ? config.slotId.trim() : "") ||
            settings.monetization.headerSlotId.trim();
          return (
            <div
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              {clientId && slotId ? (
                <div className="overflow-hidden rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-3 text-center shadow-xs">
                  <div className="mb-1 text-[10px] font-semibold tracking-widest text-[var(--cms-text-muted)] uppercase">
                    {t.sponsored}
                  </div>
                  <ins
                    className="adsbygoogle block min-h-[90px]"
                    style={{ display: "block" }}
                    data-ad-client={clientId}
                    data-ad-slot={slotId}
                    data-ad-format="auto"
                    data-full-width-responsive="true"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] px-6 py-5 shadow-xs sm:flex-row">
                  <div className="text-start">
                    <span className="text-[11px] font-bold tracking-wider text-[var(--cms-primary)] uppercase">
                      {t.sponsored}
                    </span>
                    <p className="mt-0.5 font-display text-base font-bold text-[var(--cms-text)]">
                      {block.title || "Partner Spotlight"}
                    </p>
                  </div>
                  <Link
                    to="/page/contact"
                    className="shrink-0 rounded-full border border-[var(--cms-border)] px-4 py-2 text-xs font-semibold text-[var(--cms-text)] transition hover:border-[var(--cms-primary)] hover:text-[var(--cms-primary)]"
                  >
                    {locale.startsWith("ar")
                      ? "تواصل للإعلان"
                      : "Advertise with us"}
                  </Link>
                </div>
              )}
            </div>
          );
        }

        if (block.type === "newsletter_cta") {
          if (!settings.features.enableNewsletter) return null;
          const subtitle =
            typeof config.subtitle === "string"
              ? config.subtitle
              : localizeTagline(settings.siteInfo.tagline, locale);
          return (
            <div
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <NewsletterBlock
                title={localizeBlockTitle(block.title, locale, t.dailyBriefing)}
                subtitle={
                  locale.startsWith("ar") &&
                  subtitle ===
                    "Verified reporting in English and Arabic delivered every morning."
                    ? "تقارير موثقة بالعربية والإنجليزية تصلك كل صباح."
                    : subtitle
                }
                locale={locale}
              />
            </div>
          );
        }

        if (block.type === "poll") {
          const pollId =
            typeof config.pollId === "string" && config.pollId.trim()
              ? config.pollId.trim()
              : `block-${block.id}`;
          const question =
            (locale.startsWith("ar") && typeof config.questionAr === "string"
              ? config.questionAr
              : typeof config.question === "string"
                ? config.question
                : block.title) || "";
          const rawOpts =
            locale.startsWith("ar") && Array.isArray(config.optionsAr)
              ? config.optionsAr
              : Array.isArray(config.options)
                ? config.options
                : [];
          const options = rawOpts.filter(
            (v): v is string => typeof v === "string" && v.trim().length > 0,
          );
          if (!question || options.length < 2) return null;
          return (
            <div
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <ReaderPollCard
                pollId={pollId}
                question={question}
                options={options}
                locale={locale}
              />
            </div>
          );
        }

        if (block.type === "quote_callout") {
          const quoteText =
            (typeof config.quote === "string" ? config.quote : block.title) ??
            "";
          const author =
            typeof config.author === "string" ? config.author : "";
          const role = typeof config.role === "string" ? config.role : "";
          const isDark = config.tone === "dark";
          if (!quoteText.trim()) return null;
          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <div
                className={`rounded-3xl border p-8 sm:p-10 ${
                  isDark
                    ? "border-slate-800 bg-[#0b1120] text-white shadow-md"
                    : "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] shadow-xs"
                }`}
              >
                <Quote
                  className={`h-8 w-8 ${
                    isDark ? "text-blue-400" : "text-[var(--cms-primary)]"
                  }`}
                  aria-hidden="true"
                />
                <blockquote
                  dir="auto"
                  className="mt-4 max-w-4xl font-display text-xl font-bold leading-relaxed sm:text-2xl"
                >
                  “{quoteText}”
                </blockquote>
                {(author || role) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold opacity-80">
                    {author && <span>{author}</span>}
                    {author && role && <span aria-hidden="true">·</span>}
                    {role && <span>{role}</span>}
                  </div>
                )}
              </div>
            </section>
          );
        }

        if (block.type === "author_spotlight") {
          const authors = (data.authors ?? []).slice(0, 4);
          if (authors.length === 0) return null;
          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  locale,
                  locale.startsWith("ar") ? "فريق التحرير" : "Meet the Newsroom",
                )}
              />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {authors.map((author) => (
                  <Link
                    key={author.id}
                    to={`/author/${author.slug}`}
                    className="group rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-[var(--cms-primary)]/40 hover:shadow-md"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--cms-primary)] to-indigo-600 font-display text-sm font-extrabold text-white"
                      >
                        {getAuthorInitials(author.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-bold text-[var(--cms-text)] capitalize group-hover:text-[var(--cms-primary)]">
                          {author.name}
                        </div>
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--cms-primary)] capitalize">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          <span>{author.role}</span>
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[var(--cms-text-muted)]">
                      {author.bio ||
                        (locale.startsWith("ar")
                          ? "محرر ومراسل في هيئة التحرير."
                          : "Staff correspondent and editorial contributor.")}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "topic_hubs") {
          const hubCats = categories.slice(0, 6);
          if (hubCats.length === 0) return null;
          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  locale,
                  t.exploreTopics,
                )}
              />
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {hubCats.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/category/${cat.slug}`}
                    className="group flex items-start justify-between gap-3 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs transition hover:border-[var(--cms-primary)]/40 hover:shadow-md"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color || "#2563eb" }}
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-base font-extrabold text-[var(--cms-text)] group-hover:text-[var(--cms-primary)]">
                          {localizeCategoryName(cat.name, locale, cat.slug)}
                        </h3>
                      </div>
                      {cat.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--cms-text-muted)]">
                          {cat.description}
                        </p>
                      )}
                    </div>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[var(--cms-text-muted)] transition group-hover:text-[var(--cms-primary)]"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "cta_banner") {
          const badge =
            typeof config.badge === "string" ? config.badge : "";
          const headline =
            (typeof config.headline === "string"
              ? config.headline
              : block.title) ?? "";
          const description =
            typeof config.description === "string" ? config.description : "";
          const buttonLabel =
            (typeof config.buttonLabel === "string"
              ? config.buttonLabel
              : locale.startsWith("ar")
                ? "اقرأ المزيد"
                : "Explore Now") ?? "";
          const buttonUrl =
            typeof config.buttonUrl === "string" && config.buttonUrl.trim()
              ? config.buttonUrl.trim()
              : "/search";
          if (!headline.trim()) return null;
          return (
            <section
              key={block.id}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-gradient-to-r from-[var(--cms-primary)] to-indigo-700 p-7 text-white shadow-md sm:flex-row sm:items-center sm:p-10">
                <div className="max-w-2xl">
                  {badge && (
                    <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wider uppercase">
                      {badge}
                    </span>
                  )}
                  <h2
                    dir="auto"
                    className="mt-3 font-display text-2xl font-extrabold tracking-tight sm:text-3xl"
                  >
                    {headline}
                  </h2>
                  {description && (
                    <p
                      dir="auto"
                      className="mt-2 text-sm leading-relaxed text-white/85"
                    >
                      {description}
                    </p>
                  )}
                </div>
                <Link
                  to={buttonUrl}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-slate-100"
                >
                  <span>{buttonLabel}</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </section>
          );
        }

        if (block.type === "editors_picks_mosaic") {
          const { catSlug, blockLocale, items, catMeta } = resolveBlockArticles(
            config,
            6,
            true,
          );
          const pool = items.length > 0 ? items : editionLatest.slice(0, 6);
          if (pool.length === 0) return null;
          const bt = getPublicTranslations(blockLocale);
          const lead = pool[0]!;
          const middle = pool.slice(1, 3);
          const list = pool.slice(3, 6);
          return (
            <section
              key={block.id}
              dir={catSlug === "arabic" ? "rtl" : undefined}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  blockLocale,
                  blockLocale.startsWith("ar")
                    ? "اختيارات المحررين"
                    : "Editors' Picks",
                )}
                actionHref={catMeta ? `/category/${catMeta.slug}` : undefined}
                actionLabel={catMeta ? bt.viewAll : undefined}
              />
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <ArticleCard article={lead} locale={blockLocale} featured />
                </div>

                {middle.length > 0 && (
                  <div className="grid gap-5 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
                    {middle.map((item) => (
                      <article
                        key={item.id}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] shadow-xs transition hover:border-[var(--cms-primary)]/40 hover:shadow-md"
                      >
                        <Link
                          to={`/article/${item.slug}`}
                          className="relative block aspect-[16/9] overflow-hidden bg-[var(--cms-surface-muted)]"
                        >
                          <img
                            src={resolveArticleCoverUrl(item)}
                            alt={item.coverMedia?.altText ?? item.title}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                            loading="lazy"
                          />
                          {item.primaryCategory && (
                            <span className="absolute top-2.5 start-2.5 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                              {localizeCategoryName(
                                item.primaryCategory.name,
                                blockLocale,
                                item.primaryCategory.slug,
                              )}
                            </span>
                          )}
                        </Link>
                        <div className="p-4">
                          <h3
                            dir="auto"
                            className="line-clamp-2 font-display text-base font-bold leading-snug text-[var(--cms-text)] group-hover:text-[var(--cms-primary)]"
                          >
                            <Link to={`/article/${item.slug}`}>
                              {item.title}
                            </Link>
                          </h3>
                          <div className="mt-2.5">
                            <AuthorMeta article={item} locale={blockLocale} />
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                <div className="rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs lg:col-span-3">
                  <div className="mb-3 flex items-center justify-between border-b border-[var(--cms-border)] pb-2.5">
                    <span className="text-xs font-extrabold tracking-wider text-[var(--cms-primary)] uppercase">
                      {blockLocale.startsWith("ar")
                        ? "مختارات سريعة"
                        : "Staff Briefing"}
                    </span>
                  </div>
                  <ol className="divide-y divide-[var(--cms-border)]/70">
                    {(list.length > 0 ? list : pool.slice(1, 5)).map(
                      (item, idx) => (
                        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                          <Link
                            to={`/article/${item.slug}`}
                            className="group flex items-start gap-3"
                          >
                            <span className="font-display text-lg font-extrabold leading-none text-[var(--cms-primary)]/45 tabular-nums group-hover:text-[var(--cms-primary)]">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <div className="min-w-0">
                              <h4
                                dir="auto"
                                className="line-clamp-2 text-sm font-bold leading-snug text-[var(--cms-text)] group-hover:text-[var(--cms-primary)]"
                              >
                                {item.title}
                              </h4>
                              <p className="mt-1 text-[11px] text-[var(--cms-text-muted)]">
                                {bt.minShort(item.readingTimeMin)}
                              </p>
                            </div>
                          </Link>
                        </li>
                      ),
                    )}
                  </ol>
                </div>
              </div>
            </section>
          );
        }

        if (block.type === "magazine_feature_split") {
          const { catSlug, blockLocale, items, catMeta } = resolveBlockArticles(
            config,
            5,
          );
          const pool = items.length > 0 ? items : editionLatest.slice(0, 5);
          if (pool.length === 0) return null;
          const bt = getPublicTranslations(blockLocale);
          const lead = pool[0]!;
          const sideItems = pool.slice(1, 5);
          return (
            <section
              key={block.id}
              dir={catSlug === "arabic" ? "rtl" : undefined}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  blockLocale,
                  blockLocale.startsWith("ar") ? "ملف خاص" : "In Focus",
                )}
                actionHref={catMeta ? `/category/${catMeta.slug}` : undefined}
                actionLabel={catMeta ? bt.viewAll : undefined}
              />
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-6">
                  <ArticleCard article={lead} locale={blockLocale} />
                </div>
                <div className="flex flex-col justify-between divide-y divide-[var(--cms-border)] rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs lg:col-span-6">
                  {sideItems.map((item) => (
                    <article
                      key={item.id}
                      className="group flex items-center gap-4 py-3.5 first:pt-0 last:pb-0"
                    >
                      <Link
                        to={`/article/${item.slug}`}
                        className="relative h-20 w-28 shrink-0 overflow-hidden rounded-xl bg-[var(--cms-surface-muted)]"
                      >
                        <img
                          src={resolveArticleCoverUrl(item)}
                          alt={item.coverMedia?.altText ?? item.title}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.05]"
                          loading="lazy"
                        />
                      </Link>
                      <div className="min-w-0 flex-1">
                        {item.primaryCategory && (
                          <span
                            className="inline-block text-[10px] font-bold tracking-wider uppercase"
                            style={{
                              color:
                                item.primaryCategory.color ||
                                "var(--cms-primary)",
                            }}
                          >
                            {localizeCategoryName(
                              item.primaryCategory.name,
                              blockLocale,
                              item.primaryCategory.slug,
                            )}
                          </span>
                        )}
                        <h3
                          dir="auto"
                          className="mt-1 line-clamp-2 font-display text-sm font-bold leading-snug text-[var(--cms-text)] group-hover:text-[var(--cms-primary)] sm:text-base"
                        >
                          <Link to={`/article/${item.slug}`}>{item.title}</Link>
                        </h3>
                        <div className="mt-1.5">
                          <AuthorMeta article={item} locale={blockLocale} />
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          );
        }

        if (block.type === "compact_news_list") {
          const { catSlug, blockLocale, items, catMeta } = resolveBlockArticles(
            config,
            6,
          );
          const pool = items.length > 0 ? items : editionLatest.slice(0, 6);
          if (pool.length === 0) return null;
          const bt = getPublicTranslations(blockLocale);
          return (
            <section
              key={block.id}
              dir={catSlug === "arabic" ? "rtl" : undefined}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  blockLocale,
                  blockLocale.startsWith("ar") ? "موجز الأخبار" : "News Wire",
                )}
                actionHref={catMeta ? `/category/${catMeta.slug}` : undefined}
                actionLabel={catMeta ? bt.viewAll : undefined}
              />
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {pool.map((item) => (
                  <article
                    key={item.id}
                    className="group flex items-center gap-3.5 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-3.5 shadow-xs transition hover:border-[var(--cms-primary)]/40 hover:shadow-sm"
                  >
                    <Link
                      to={`/article/${item.slug}`}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--cms-surface-muted)]"
                    >
                      <img
                        src={resolveArticleCoverUrl(item)}
                        alt={item.coverMedia?.altText ?? item.title}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--cms-text-muted)]">
                        {item.primaryCategory && (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor:
                                  item.primaryCategory.color || "#2563eb",
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {localizeCategoryName(
                                item.primaryCategory.name,
                                blockLocale,
                                item.primaryCategory.slug,
                              )}
                            </span>
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">
                          {bt.minShort(item.readingTimeMin)}
                        </span>
                      </div>
                      <h3
                        dir="auto"
                        className="mt-1 line-clamp-2 font-display text-sm font-bold leading-snug text-[var(--cms-text)] group-hover:text-[var(--cms-primary)]"
                      >
                        <Link to={`/article/${item.slug}`}>{item.title}</Link>
                      </h3>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "opinion_columns") {
          const { catSlug, blockLocale, items, catMeta } = resolveBlockArticles(
            config,
            3,
          );
          const pool = items.length > 0 ? items : editionLatest.slice(0, 3);
          if (pool.length === 0) return null;
          const bt = getPublicTranslations(blockLocale);
          return (
            <section
              key={block.id}
              dir={catSlug === "arabic" ? "rtl" : undefined}
              className="mx-auto mt-12 max-w-7xl px-4 sm:px-6"
            >
              <SectionHeading
                title={localizeBlockTitle(
                  block.title,
                  blockLocale,
                  blockLocale.startsWith("ar")
                    ? "آراء وتحليلات"
                    : "Opinion & Analysis",
                )}
                actionHref={catMeta ? `/category/${catMeta.slug}` : undefined}
                actionLabel={catMeta ? bt.viewAll : undefined}
              />
              <div className="grid gap-5 md:grid-cols-3">
                {pool.map((item) => {
                  const authorName = item.author?.name ?? bt.editorialDesk;
                  return (
                    <article
                      key={item.id}
                      className="group flex flex-col justify-between rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 p-6 shadow-xs transition hover:border-[var(--cms-primary)]/40 hover:bg-[var(--cms-surface)] hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--cms-primary)]/12 font-display text-sm font-extrabold text-[var(--cms-primary)]"
                          >
                            {getAuthorInitials(authorName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[var(--cms-text)] capitalize">
                              {authorName}
                            </p>
                            <p className="text-[11px] text-[var(--cms-text-muted)]">
                              {formatShortDate(item.publishedAt, blockLocale)}
                            </p>
                          </div>
                        </div>
                        <h3
                          dir="auto"
                          className="mt-4 font-display text-lg font-extrabold italic leading-snug text-[var(--cms-text)] group-hover:text-[var(--cms-primary)]"
                        >
                          <Link to={`/article/${item.slug}`}>
                            “{item.title}”
                          </Link>
                        </h3>
                        {item.excerpt && (
                          <p
                            dir="auto"
                            className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[var(--cms-text-muted)]"
                          >
                            {item.excerpt}
                          </p>
                        )}
                      </div>
                      <div className="mt-5 border-t border-[var(--cms-border)]/70 pt-3">
                        <Link
                          to={`/article/${item.slug}`}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--cms-primary)] hover:underline"
                        >
                          <span>
                            {blockLocale.startsWith("ar")
                              ? "اقرأ المقال"
                              : "Read Column"}
                          </span>
                          <ArrowUpRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        }

        return null;
      })}
    </div>
  );
}
