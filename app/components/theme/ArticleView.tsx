import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  List,
  Mail,
  MessageSquare,
  Share2,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  extractHeadingsFromHtml,
  resolveVideoEmbed,
} from "~/lib/article-format";
import {
  getPublicTranslations,
  isArabicText,
  localizeCategoryName,
} from "~/lib/i18n";
import {
  DEFAULT_ARTICLE_DISPLAY_META,
  POST_FORMAT_LABELS,
  type ArticleDisplayMeta,
} from "~/lib/post-formats";
import type { ArticleDetail, ArticleSummary } from "~/services/articles.server";
import type { PublicCommentItem } from "~/services/comments.server";
import {
  ArticleCard,
  formatShortDate,
  resolveArticleCoverUrl,
} from "~/components/theme/HomepageRenderer";
import { LiveBlogFeed } from "~/components/theme/LiveBlogFeed";
import { StoryReactionsBar } from "~/components/theme/StoryReactionsBar";
import { ThreadedComments } from "~/components/theme/ThreadedComments";
import type { LiveBlogPayload } from "~/routes/api.live-updates";
import type { NormalizedSiteSettings } from "~/components/theme/ThemeTokens";

interface ArticleViewProps {
  article: ArticleDetail;
  related: ArticleSummary[];
  settings: NormalizedSiteSettings;
  comments?: { total: number; tree: PublicCommentItem[] };
  liveBlog?: LiveBlogPayload;
  displayMeta?: ArticleDisplayMeta;
  isPreview?: boolean;
}

type FontScale = "normal" | "large";

function getAuthorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "E";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

function SidebarNewsletterCard({ locale }: { locale: string }) {
  const t = getPublicTranslations(locale);
  const isArabic = locale.startsWith("ar");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );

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
    <div className="rounded-2xl bg-[#0b1120] p-5 text-white shadow-md ring-1 ring-white/10">
      <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-blue-300">
        <Mail className="h-3 w-3" aria-hidden="true" />
        <span>{t.morningBriefing}</span>
      </div>
      <h3 className="mt-3 font-display text-lg font-extrabold leading-snug tracking-[-0.015em] text-white">
        {t.dailyBriefing}
      </h3>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
        {isArabic
          ? "ملخص صباحي لأهم التقارير والتحليلات مباشرة إلى بريدك."
          : "Essential reporting and analysis delivered to your inbox every morning."}
      </p>
      <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t.emailPlaceholder}
          className="w-full rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={status === "loading"}
          className="w-full rounded-xl bg-[var(--cms-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50"
        >
          {status === "loading" ? t.subscribing : t.subscribe}
        </button>
      </form>
      {status === "done" && (
        <p className="mt-2.5 text-xs font-medium text-emerald-400">
          {t.subscribed}
        </p>
      )}
      {status === "error" && (
        <p className="mt-2.5 text-xs font-medium text-rose-400">
          {t.subscribeError}
        </p>
      )}
    </div>
  );
}

export function ArticleView({
  article,
  related,
  settings,
  comments,
  liveBlog,
  displayMeta = DEFAULT_ARTICLE_DISPLAY_META,
  isPreview = false,
}: ArticleViewProps) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fontScale, setFontScale] = useState<FontScale>("normal");
  const [shareUrl, setShareUrl] = useState("");
  const [readProgress, setReadProgress] = useState(0);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);

  const articleIsArabic = isArabicText(article.title);
  const locale = articleIsArabic ? "ar" : settings.siteInfo.locale;
  const isArabic = locale.startsWith("ar");
  const t = getPublicTranslations(locale);

  const { htmlWithIds, headings } = useMemo(
    () => extractHeadingsFromHtml(article.contentHtml),
    [article.contentHtml],
  );
  const videoEmbed = useMemo(
    () => resolveVideoEmbed(article.videoUrl),
    [article.videoUrl],
  );

  useEffect(() => {
    setShareUrl(window.location.href);
    try {
      const raw = window.localStorage.getItem("cms_bookmarks");
      const list: number[] = raw ? (JSON.parse(raw) as number[]) : [];
      setSaved(list.includes(article.id));

      const savedScale = window.localStorage.getItem("cms_font_scale");
      if (savedScale === "large" || savedScale === "normal") {
        setFontScale(savedScale);
      }
    } catch {
      // Ignore storage access errors.
    }

    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setReadProgress(0);
      } else {
        setReadProgress(
          Math.min(100, Math.max(0, Math.round((window.scrollY / docHeight) * 100))),
        );
      }

      if (headings.length > 0) {
        let currentId: string | null = headings[0]?.id ?? null;
        for (const h of headings) {
          const el = document.getElementById(h.id);
          if (el && el.getBoundingClientRect().top <= 140) {
            currentId = h.id;
          }
        }
        setActiveHeadingId(currentId);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    if (!isPreview) {
      fetch(`/api/articles/${article.id}/view`, { method: "POST" }).catch(() => {
        // Ignore view-beacon network errors.
      });
    }

    return () => window.removeEventListener("scroll", onScroll);
  }, [article.id, isPreview, headings]);

  function handleToggleBookmark() {
    try {
      const raw = window.localStorage.getItem("cms_bookmarks");
      const list: number[] = raw ? (JSON.parse(raw) as number[]) : [];
      const next = list.includes(article.id)
        ? list.filter((id) => id !== article.id)
        : [...list, article.id];
      window.localStorage.setItem("cms_bookmarks", JSON.stringify(next));
      setSaved(next.includes(article.id));
    } catch {
      setSaved((v) => !v);
    }
  }

  function handleToggleFontScale() {
    const next: FontScale = fontScale === "normal" ? "large" : "normal";
    setFontScale(next);
    try {
      window.localStorage.setItem("cms_font_scale", next);
    } catch {
      // Ignore storage access errors.
    }
  }

  async function handleCopyLink() {
    const url = shareUrl || `/article/${article.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors.
    }
  }

  const encodedUrl = encodeURIComponent(shareUrl || `/article/${article.slug}`);
  const encodedTitle = encodeURIComponent(article.title);
  const localizedCategory = article.primaryCategory
    ? localizeCategoryName(
        article.primaryCategory.name,
        locale,
        article.primaryCategory.slug,
      )
    : null;
  const showBreakingBadge =
    article.isBreaking && article.primaryCategory?.slug !== "breaking-news";
  const showInBrief =
    Boolean(article.excerpt?.trim()) &&
    article.excerpt!.trim() !== (article.subtitle ?? "").trim();
  const authorName = article.author?.name ?? t.editorialDesk;
  const authorInitials = getAuthorInitials(authorName);
  const BreadcrumbChevron = isArabic ? ChevronLeft : ChevronRight;
  const postFormat = displayMeta.postFormat ?? "article";
  const postHeader = displayMeta.postHeader ?? "standard";
  const formatBadge =
    postFormat !== "article" ? POST_FORMAT_LABELS[postFormat] : null;
  const coverUrl = resolveArticleCoverUrl(article);
  const prevStory = related[0] ?? null;
  const nextStory = related[1] ?? null;

  return (
    <div
      data-post-header={postHeader}
      data-post-format={postFormat}
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10"
    >
      {/* Reading Progress Bar */}
      {!isPreview && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 bg-transparent"
        >
          <div
            className="h-full bg-[var(--cms-primary)] transition-[width] duration-150"
            style={{ width: `${readProgress}%` }}
          />
        </div>
      )}

      {/* Full-Bleed Hero Header */}
      {postHeader === "full-bleed-hero" && (
        <section className="relative mb-8 overflow-hidden rounded-3xl bg-[#0b1120] text-white shadow-lg">
          <img
            src={coverUrl}
            alt={article.coverMedia?.altText ?? article.title}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/20"
          />
          <div className="relative flex min-h-[380px] flex-col justify-end p-6 sm:min-h-[440px] sm:p-10">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {article.primaryCategory && localizedCategory && (
                <Link
                  to={`/category/${article.primaryCategory.slug}`}
                  className="rounded-full bg-[var(--cms-primary)] px-3.5 py-1 font-bold text-white"
                >
                  {localizedCategory}
                </Link>
              )}
              {formatBadge && (
                <span className="rounded-full bg-white/15 px-3 py-1 font-bold text-white backdrop-blur-xs">
                  {isArabic ? formatBadge.ar : formatBadge.en}
                </span>
              )}
              {showBreakingBadge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cms-accent)] px-3 py-1 font-bold text-white uppercase">
                  <Zap className="h-3 w-3 fill-current" aria-hidden="true" />
                  {t.breaking}
                </span>
              )}
            </div>
            <h1
              dir="auto"
              className="mt-4 max-w-4xl font-display text-3xl font-extrabold leading-[1.15] tracking-[-0.025em] text-white sm:text-4xl lg:text-5xl"
            >
              {article.title}
            </h1>
            {article.subtitle && (
              <p
                dir="auto"
                className="mt-3 max-w-3xl text-base leading-relaxed text-slate-200 sm:text-lg"
              >
                {article.subtitle}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Split Editorial (50/50) Header */}
      {postHeader === "split-editorial" && (
        <section className="mb-8 grid overflow-hidden rounded-3xl border border-[var(--cms-border)] bg-[var(--cms-surface)] shadow-xs lg:grid-cols-12">
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {article.primaryCategory && localizedCategory && (
                <Link
                  to={`/category/${article.primaryCategory.slug}`}
                  className="rounded-full bg-[var(--cms-primary)]/10 px-3 py-1 font-bold text-[var(--cms-primary)]"
                >
                  {localizedCategory}
                </Link>
              )}
              {formatBadge && (
                <span className="rounded-full bg-[var(--cms-surface-muted)] px-3 py-1 font-bold text-[var(--cms-text)]">
                  {isArabic ? formatBadge.ar : formatBadge.en}
                </span>
              )}
            </div>
            <h1
              dir="auto"
              className="mt-4 font-display text-3xl font-extrabold leading-[1.15] tracking-[-0.025em] text-[var(--cms-text)] sm:text-4xl"
            >
              {article.title}
            </h1>
            {article.subtitle && (
              <p
                dir="auto"
                className="mt-3 text-base leading-relaxed text-[var(--cms-text-muted)]"
              >
                {article.subtitle}
              </p>
            )}
          </div>
          <div className="aspect-[4/3] bg-[var(--cms-surface-muted)] lg:col-span-6 lg:aspect-auto lg:min-h-[340px]">
            <img
              src={coverUrl}
              alt={article.coverMedia?.altText ?? article.title}
              className="h-full w-full object-cover"
            />
          </div>
        </section>
      )}

      {/* Dark Cinema Header */}
      {postHeader === "dark-cinema" && (
        <section className="mb-8 rounded-3xl bg-[#0b1120] p-6 text-white shadow-lg sm:p-10">
          <div className="mx-auto max-w-4xl">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {article.primaryCategory && localizedCategory && (
                <Link
                  to={`/category/${article.primaryCategory.slug}`}
                  className="rounded-full bg-blue-500/20 px-3 py-1 font-bold text-blue-300"
                >
                  {localizedCategory}
                </Link>
              )}
              {formatBadge && (
                <span className="rounded-full bg-white/10 px-3 py-1 font-bold text-slate-200">
                  {isArabic ? formatBadge.ar : formatBadge.en}
                </span>
              )}
            </div>
            <h1
              dir="auto"
              className="mt-4 font-display text-3xl font-extrabold leading-[1.15] tracking-[-0.025em] text-white sm:text-4xl lg:text-5xl"
            >
              {article.title}
            </h1>
            {article.subtitle && (
              <p
                dir="auto"
                className="mt-3 text-base leading-relaxed text-slate-300 sm:text-lg"
              >
                {article.subtitle}
              </p>
            )}
          </div>
          <div className="mt-6 overflow-hidden rounded-2xl bg-black shadow-xl ring-1 ring-white/10">
            {videoEmbed ? (
              videoEmbed.kind === "iframe" ? (
                <iframe
                  src={videoEmbed.src}
                  title={article.title}
                  className="aspect-video w-full"
                  allowFullScreen
                />
              ) : (
                <video src={videoEmbed.src} controls className="aspect-video w-full" />
              )
            ) : (
              <img
                src={coverUrl}
                alt={article.coverMedia?.altText ?? article.title}
                className="aspect-video w-full object-cover"
              />
            )}
          </div>
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Main 8-Column Reading Column */}
        <article
          dir={articleIsArabic ? "rtl" : undefined}
          className="min-w-0 lg:col-span-8"
        >
          <div className="rounded-3xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-6 shadow-xs sm:p-10">
            {/* Compact Breadcrumbs */}
            <nav
              aria-label="Breadcrumb"
              className="mb-5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--cms-text-muted)]"
            >
              <Link to="/" className="transition hover:text-[var(--cms-primary)]">
                {t.home}
              </Link>
              {article.primaryCategory && localizedCategory && (
                <>
                  <BreadcrumbChevron className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  <Link
                    to={`/category/${article.primaryCategory.slug}`}
                    className="text-[var(--cms-text)] transition hover:text-[var(--cms-primary)]"
                  >
                    {localizedCategory}
                  </Link>
                </>
              )}
            </nav>

            {/* Header */}
            <header className={postHeader === "minimal-centered" ? "text-center" : ""}>
              <div
                className={`flex flex-wrap items-center gap-2.5 text-xs ${
                  postHeader === "minimal-centered" ? "justify-center" : ""
                }`}
              >
                {article.primaryCategory && localizedCategory && (
                  <Link
                    to={`/category/${article.primaryCategory.slug}`}
                    className="rounded-full bg-[var(--cms-primary)]/10 px-3.5 py-1 font-bold text-[var(--cms-primary)] transition hover:bg-[var(--cms-primary)]/15"
                  >
                    {localizedCategory}
                  </Link>
                )}
                {formatBadge && (
                  <span className="rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)] px-3 py-1 font-bold text-[var(--cms-text)]">
                    {isArabic ? formatBadge.ar : formatBadge.en}
                  </span>
                )}
                {showBreakingBadge && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cms-accent)] px-3 py-1 font-bold tracking-wide text-white uppercase">
                    <Zap className="h-3 w-3 fill-current" aria-hidden="true" />
                    {t.breaking}
                  </span>
                )}
                {settings.features.showReadingTime && (
                  <span className="inline-flex items-center gap-1 text-[var(--cms-text-muted)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.minRead(article.readingTimeMin)}</span>
                  </span>
                )}
                {settings.features.showReadingTime &&
                  settings.features.showViewCounts && (
                    <span
                      aria-hidden="true"
                      className="text-[var(--cms-border)]"
                    >
                      ·
                    </span>
                  )}
                {settings.features.showViewCounts && (
                  <span className="inline-flex items-center gap-1 text-[var(--cms-text-muted)] tabular-nums">
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{article.viewCount.toLocaleString()}</span>
                  </span>
                )}
              </div>

              {(postHeader === "standard" || postHeader === "minimal-centered") && (
                <>
                  <h1
                    dir="auto"
                    className="mt-4 font-display text-3xl font-extrabold leading-[1.15] tracking-[-0.025em] text-[var(--cms-text)] sm:text-4xl lg:text-[2.6rem]"
                  >
                    {article.title}
                  </h1>

                  {article.subtitle && (
                    <p
                      dir="auto"
                      className={`mt-3.5 text-lg leading-relaxed text-[var(--cms-text-muted)] sm:text-xl ${
                        postHeader === "minimal-centered" ? "mx-auto max-w-2xl" : ""
                      }`}
                    >
                      {article.subtitle}
                    </p>
                  )}
                </>
              )}

              {/* Full-Width Author & Share Utility Bar */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-[var(--cms-border)] py-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--cms-primary)] to-indigo-600 font-display text-sm font-extrabold text-white shadow-xs"
                  >
                    {authorInitials}
                  </span>
                  <div className="min-w-0">
                    {article.author ? (
                      <Link
                        to={`/author/${article.author.slug}`}
                        className="block font-display text-sm font-bold text-[var(--cms-text)] capitalize transition hover:text-[var(--cms-primary)]"
                      >
                        {authorName}
                      </Link>
                    ) : (
                      <span className="block font-display text-sm font-bold text-[var(--cms-text)]">
                        {authorName}
                      </span>
                    )}
                    <time className="block text-xs text-[var(--cms-text-muted)]">
                      {formatShortDate(
                        article.publishedAt ?? article.createdAt,
                        locale,
                      )}
                    </time>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleToggleFontScale}
                    aria-label={
                      fontScale === "large"
                        ? "Reset reading text size"
                        : "Increase reading text size"
                    }
                    className={`inline-flex h-9 items-center rounded-full border px-3 font-display text-xs font-bold transition ${
                      fontScale === "large"
                        ? "border-[var(--cms-primary)] bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
                        : "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] hover:bg-[var(--cms-surface-muted)]"
                    }`}
                  >
                    Aa
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 font-semibold transition ${
                      saved
                        ? "border-[var(--cms-primary)] bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
                        : "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] hover:bg-[var(--cms-surface-muted)]"
                    }`}
                  >
                    <Bookmark
                      className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`}
                      aria-hidden="true"
                    />
                    <span>{saved ? t.saved : t.saveStory}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3.5 font-semibold text-[var(--cms-text)] transition hover:bg-[var(--cms-surface-muted)]"
                  >
                    {copied ? (
                      <Check
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : (
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copied ? t.copied : t.copyLink}</span>
                  </button>

                  {!isPreview &&
                    settings.features.enableComments &&
                    comments && (
                      <a
                        href="#comments"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3 font-semibold text-[var(--cms-text)] tabular-nums transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                      aria-label={
                        isArabic
                          ? `الانتقال إلى التعليقات (${comments.total})`
                          : `Jump to comments (${comments.total})`
                      }
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{comments.total}</span>
                    </a>
                  )}

                  <a
                    href={`https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Share on X"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-3.5 w-3.5 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </a>

                  <a
                    href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Share on WhatsApp"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] transition hover:border-emerald-500/50 hover:text-emerald-600"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                    </svg>
                  </a>

                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Share on Facebook"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] transition hover:border-blue-600/50 hover:text-blue-600"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4 fill-current"
                      aria-hidden="true"
                    >
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                    </svg>
                  </a>
                </div>
              </div>
            </header>

            {/* Aligned Hero Media (shown for Standard & Minimal-Centered when video or cover exists) */}
            {(postHeader === "standard" ||
              (postHeader === "minimal-centered" && Boolean(videoEmbed))) &&
              (videoEmbed ? (
                <div className="mt-7 overflow-hidden rounded-2xl bg-slate-950 shadow-sm">
                  {videoEmbed.kind === "iframe" ? (
                    <iframe
                      src={videoEmbed.src}
                      title={article.title}
                      className="aspect-video w-full"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={videoEmbed.src}
                      controls
                      className="aspect-video w-full"
                    />
                  )}
                </div>
              ) : (
                <figure className="mt-7">
                  <img
                    src={coverUrl}
                    alt={article.coverMedia?.altText ?? article.title}
                    className="aspect-[16/9] w-full rounded-2xl object-cover shadow-xs ring-1 ring-black/5"
                  />
                  {article.coverMedia?.caption && (
                    <figcaption className="mt-2.5 text-center text-xs text-[var(--cms-text-muted)]">
                      {article.coverMedia.caption}
                    </figcaption>
                  )}
                </figure>
              ))}

            {/* In-Brief Summary Callout */}
            {showInBrief && (
              <div
                dir="auto"
                className="mt-7 rounded-2xl border border-[var(--cms-border)] border-s-4 border-s-[var(--cms-primary)] bg-[var(--cms-surface-muted)]/60 p-4 sm:p-5"
              >
                <div className="text-[11px] font-bold tracking-wider text-[var(--cms-primary)] uppercase">
                  {isArabic ? "ملخص سريع" : "In Brief"}
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--cms-text)] sm:text-[15px]">
                  {article.excerpt}
                </p>
              </div>
            )}

            {/* Live Blog Timeline */}
            {!isPreview && liveBlog && (
              <LiveBlogFeed
                articleId={article.id}
                initialData={liveBlog}
                locale={locale}
              />
            )}

            {/* Article Prose Body */}
            <div
              dir="auto"
              className={`prose-editorial mt-8 ${
                postFormat === "opinion-essay"
                  ? "border-s-2 border-[var(--cms-primary)]/30 ps-5 sm:ps-7"
                  : ""
              }`}
              style={
                fontScale === "large"
                  ? { fontSize: "1.1875rem", lineHeight: 1.9 }
                  : undefined
              }
              dangerouslySetInnerHTML={{ __html: htmlWithIds }}
            />

            {/* Review Scorecard Box */}
            {postFormat === "review-scorecard" &&
              (displayMeta.reviewScore !== null ||
                displayMeta.reviewPros.length > 0 ||
                displayMeta.reviewCons.length > 0) && (
                <section
                  aria-label="Editorial Review Scorecard"
                  className="mt-8 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/50 p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cms-border)] pb-4">
                    <div className="inline-flex items-center gap-2 font-display text-base font-extrabold text-[var(--cms-text)]">
                      <Award
                        className="h-5 w-5 text-[var(--cms-primary)]"
                        aria-hidden="true"
                      />
                      <span>
                        {isArabic ? "خلاصة التقييم" : "Editorial Scorecard"}
                      </span>
                    </div>
                    {displayMeta.reviewScore !== null && (
                      <span className="rounded-full bg-[var(--cms-primary)] px-4 py-1 font-display text-sm font-extrabold text-white tabular-nums">
                        {`${displayMeta.reviewScore} / 10`}
                      </span>
                    )}
                  </div>

                  {(displayMeta.reviewPros.length > 0 ||
                    displayMeta.reviewCons.length > 0) && (
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      {displayMeta.reviewPros.length > 0 && (
                        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4">
                          <div className="text-xs font-bold tracking-wider text-emerald-800 uppercase">
                            {isArabic ? "المميزات" : "The Good"}
                          </div>
                          <ul className="mt-2.5 space-y-1.5 text-sm text-[var(--cms-text)]">
                            {displayMeta.reviewPros.map((pro, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <CheckCircle2
                                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                                  aria-hidden="true"
                                />
                                <span dir="auto">{pro}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {displayMeta.reviewCons.length > 0 && (
                        <div className="rounded-xl border border-rose-200/70 bg-rose-50/50 p-4">
                          <div className="text-xs font-bold tracking-wider text-rose-800 uppercase">
                            {isArabic ? "العيوب" : "Could Be Better"}
                          </div>
                          <ul className="mt-2.5 space-y-1.5 text-sm text-[var(--cms-text)]">
                            {displayMeta.reviewCons.map((con, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <XCircle
                                  className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                                  aria-hidden="true"
                                />
                                <span dir="auto">{con}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

            {/* In-article Ad Slot */}
            {settings.monetization.enabled &&
              settings.monetization.inArticleSlotId && (
                <div className="my-8 flex min-h-[90px] items-center justify-center rounded-2xl border border-dashed border-[var(--cms-border)] bg-[var(--cms-surface-muted)] text-xs font-medium tracking-wider text-[var(--cms-text-muted)] uppercase">
                  {t.sponsored} · {settings.monetization.inArticleSlotId}
                </div>
              )}

            {/* Story Reactions */}
            {!isPreview && settings.features.enableReactions && (
              <StoryReactionsBar articleId={article.id} locale={locale} />
            )}

            {/* Topic Tags */}
            {article.tags.length > 0 && (
              <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-[var(--cms-border)] pt-6">
                <span className="text-xs font-semibold text-[var(--cms-text-muted)]">
                  {isArabic ? "الوسوم:" : "Topics:"}
                </span>
                {article.tags.map((tag) => (
                  <Link
                    key={tag.id}
                    to={`/tag/${tag.slug}`}
                    className="rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/70 px-3 py-1 text-xs font-semibold text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:bg-[var(--cms-surface)] hover:text-[var(--cms-primary)]"
                  >
                    #{tag.name}
                  </Link>
                ))}
              </div>
            )}

            {/* Upgraded Author Bio Card */}
            {article.author && (
              <div className="mt-8 flex flex-col gap-4 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/50 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <span
                    aria-hidden="true"
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--cms-primary)] to-indigo-600 font-display text-lg font-extrabold text-white shadow-xs"
                  >
                    {authorInitials}
                  </span>
                  <div>
                    <div className="text-[11px] font-bold tracking-wider text-[var(--cms-primary)] uppercase">
                      {t.aboutAuthor}
                    </div>
                    <Link
                      to={`/author/${article.author.slug}`}
                      className="mt-0.5 block font-display text-xl font-extrabold text-[var(--cms-text)] capitalize transition hover:text-[var(--cms-primary)]"
                    >
                      {article.author.name}
                    </Link>
                    <p className="mt-1 max-w-xl text-sm leading-relaxed text-[var(--cms-text-muted)]">
                      {article.author.bio ||
                        (isArabic
                          ? "مراسل ومحرر في غرفة الأخبار، يغطي التقنية والسياسة الرقمية والإعلام المعاصر."
                          : "Staff correspondent covering technology, policy, and digital media.")}
                    </p>
                  </div>
                </div>

                <Link
                  to={`/author/${article.author.slug}`}
                  className="inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 text-xs font-semibold text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                >
                  {isArabic ? "عرض الملف" : "View profile"}
                </Link>
              </div>
            )}

            {/* Previous / Next Story Navigation */}
            {!isPreview && (prevStory || nextStory) && (
              <nav
                aria-label={isArabic ? "المقالات المجاورة" : "Adjacent stories"}
                className="mt-8 grid gap-4 border-t border-[var(--cms-border)] pt-6 sm:grid-cols-2"
              >
                {prevStory ? (
                  <Link
                    to={`/article/${prevStory.slug}`}
                    className="group rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/40 p-4 transition hover:border-[var(--cms-primary)]/40 hover:bg-[var(--cms-surface)]"
                  >
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[var(--cms-text-muted)] uppercase">
                      {isArabic ? (
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{isArabic ? "المقال السابق" : "Previous Story"}</span>
                    </div>
                    <div
                      dir="auto"
                      className="mt-1.5 line-clamp-2 font-display text-sm font-bold text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)]"
                    >
                      {prevStory.title}
                    </div>
                  </Link>
                ) : (
                  <div />
                )}

                {nextStory && (
                  <Link
                    to={`/article/${nextStory.slug}`}
                    className="group rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/40 p-4 text-end transition hover:border-[var(--cms-primary)]/40 hover:bg-[var(--cms-surface)]"
                  >
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[var(--cms-text-muted)] uppercase">
                      <span>{isArabic ? "المقال التالي" : "Next Story"}</span>
                      {isArabic ? (
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </div>
                    <div
                      dir="auto"
                      className="mt-1.5 line-clamp-2 font-display text-sm font-bold text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)]"
                    >
                      {nextStory.title}
                    </div>
                  </Link>
                )}
              </nav>
            )}
          </div>

          {/* Threaded Comments */}
          {!isPreview && settings.features.enableComments && comments && (
            <ThreadedComments
              articleId={article.id}
              initialTree={comments.tree}
              initialTotal={comments.total}
              locale={locale}
            />
          )}
        </article>

        {/* Right Sticky Sidebar (4 cols) */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="sticky top-20 space-y-6">
            {headings.length > 0 && (
              <div className="rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--cms-text)] uppercase">
                    <List
                      className="h-3.5 w-3.5 text-[var(--cms-primary)]"
                      aria-hidden="true"
                    />
                    <span>{t.tableOfContents}</span>
                  </div>
                  <span className="rounded-full bg-[var(--cms-primary)]/10 px-2 py-0.5 text-[11px] font-bold text-[var(--cms-primary)] tabular-nums">
                    {readProgress}%
                  </span>
                </div>

                <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[var(--cms-surface-muted)]">
                  <div
                    className="h-full rounded-full bg-[var(--cms-primary)] transition-[width] duration-150"
                    style={{ width: `${readProgress}%` }}
                  />
                </div>

                <ul className="mt-4 space-y-2 text-sm">
                  {headings.map((h) => {
                    const isActive = activeHeadingId === h.id;
                    return (
                      <li key={h.id} className={h.level === 3 ? "ps-3" : ""}>
                        <a
                          href={`#${h.id}`}
                          className={`block border-s-2 ps-3 leading-snug transition ${
                            isActive
                              ? "border-[var(--cms-primary)] font-semibold text-[var(--cms-primary)]"
                              : "border-transparent text-[var(--cms-text-muted)] hover:border-[var(--cms-border)] hover:text-[var(--cms-text)]"
                          }`}
                        >
                          {h.text}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {related.length > 0 && (
              <div className="rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-5 shadow-xs">
                <div className="mb-4 flex items-center gap-2 border-b border-[var(--cms-border)] pb-3">
                  <span
                    aria-hidden="true"
                    className="h-4 w-1 rounded-full bg-[var(--cms-primary)]"
                  />
                  <h2 className="font-display text-sm font-extrabold tracking-tight text-[var(--cms-text)]">
                    {isArabic ? "اقرأ أيضاً" : "Up Next"}
                  </h2>
                </div>
                <ul className="divide-y divide-[var(--cms-border)]">
                  {related.slice(0, 3).map((item) => (
                    <li key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/article/${item.slug}`}
                        className="group flex items-start gap-3"
                      >
                        <div className="aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-xl bg-[var(--cms-surface-muted)]">
                          <img
                            src={resolveArticleCoverUrl(item)}
                            alt={item.coverMedia?.altText ?? item.title}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3
                            dir="auto"
                            className="line-clamp-2 font-display text-sm font-bold leading-snug text-[var(--cms-text)] transition group-hover:text-[var(--cms-primary)]"
                          >
                            {item.title}
                          </h3>
                          <time className="mt-1 block text-[11px] text-[var(--cms-text-muted)]">
                            {formatShortDate(item.publishedAt, locale)}
                          </time>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!isPreview && settings.features.enableNewsletter && (
              <SidebarNewsletterCard locale={locale} />
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Full-Width Related Stories Grid */}
      {related.length > 0 && (
        <section className="mt-14">
          <div className="mb-6 flex items-center gap-3.5">
            <span
              aria-hidden="true"
              className="h-6 w-1.5 shrink-0 rounded-full bg-[var(--cms-primary)]"
            />
            <h2 className="shrink-0 font-display text-xl font-extrabold tracking-[-0.025em] text-[var(--cms-text)] sm:text-2xl">
              {t.relatedStories}
            </h2>
            <div
              className="h-px flex-1 bg-[var(--cms-border)]"
              aria-hidden="true"
            />
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.id} article={item} locale={locale} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile Floating Action Bar */}
      {!isPreview && (
        <div className="fixed inset-x-4 bottom-4 z-40 flex items-center justify-around rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)]/95 px-4 py-2.5 text-xs font-semibold shadow-lg backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={handleToggleBookmark}
            className={`inline-flex items-center gap-1.5 ${
              saved ? "text-[var(--cms-primary)]" : "text-[var(--cms-text)]"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} />
            <span>{saved ? t.saved : t.saveStory}</span>
          </button>
          <span className="h-4 w-px bg-[var(--cms-border)]" aria-hidden="true" />
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 text-[var(--cms-text)]"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-600" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>{copied ? t.copied : t.copyLink}</span>
          </button>
          {settings.features.enableComments && comments && (
            <>
              <span
                className="h-4 w-px bg-[var(--cms-border)]"
                aria-hidden="true"
              />
              <a
                href="#comments"
                className="inline-flex items-center gap-1.5 text-[var(--cms-text)] tabular-nums"
              >
                <MessageSquare className="h-4 w-4" />
                <span>{comments.total}</span>
              </a>
            </>
          )}
        </div>
      )}

      {/* Desktop Back-to-Top Floating Pill */}
      {!isPreview && readProgress >= 25 && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label={isArabic ? "العودة إلى الأعلى" : "Back to top"}
          className="fixed end-6 bottom-6 z-40 hidden h-10 w-10 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)]/95 text-[var(--cms-text)] shadow-lg backdrop-blur-md transition hover:border-[var(--cms-primary)] hover:text-[var(--cms-primary)] lg:inline-flex"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
