import {
  Clock,
  CornerDownLeft,
  History,
  Loader2,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { getPublicTranslations } from "~/lib/i18n";
import type { SearchApiItem } from "~/routes/api.search";

const RECENT_STORAGE_KEY = "cms_recent_searches";
const MAX_RECENT = 5;

function readRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const clean = term.trim();
  if (!clean) return readRecentSearches();
  const existing = readRecentSearches().filter(
    (item) => item.toLowerCase() !== clean.toLowerCase(),
  );
  const next = [clean, ...existing].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
  return next;
}

interface CommandSearchModalProps {
  locale: string;
}

export function CommandSearchModal({ locale }: CommandSearchModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchApiItem[]>([]);
  const [mode, setMode] = useState<"trending" | "search">("trending");
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const isArabic = locale.startsWith("ar");
  const t = getPublicTranslations(locale);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    const onOpenEvent = () => {
      setIsOpen(true);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("cms:open-search", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cms:open-search", onOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setRecent(readRecentSearches());
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    const runFetch = async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&locale=${encodeURIComponent(locale)}`,
          { signal: controller.signal },
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          mode: "trending" | "search";
          items: SearchApiItem[];
        };
        setMode(payload.mode);
        setItems(payload.items ?? []);
        setActiveIndex(0);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setItems([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    if (trimmed.length === 0) {
      void runFetch();
      return () => controller.abort();
    }

    const timer = window.setTimeout(() => {
      void runFetch();
    }, 160);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, query, locale]);

  if (!isOpen) return null;

  function closeModal() {
    setIsOpen(false);
  }

  function clearRecent() {
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    setRecent([]);
  }

  function handleSelectStory(slug: string) {
    if (query.trim()) {
      setRecent(saveRecentSearch(query));
    }
    closeModal();
    navigate(`/article/${slug}`);
  }

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const selected = items[activeIndex];
      if (selected) {
        handleSelectStory(selected.slug);
      } else if (query.trim()) {
        const clean = query.trim();
        setRecent(saveRecentSearch(clean));
        closeModal();
        navigate(`/search?q=${encodeURIComponent(clean)}`);
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-16 backdrop-blur-sm sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label={isArabic ? "البحث السريع" : "Quick search"}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface)] shadow-2xl">
        {/* Search Input Row */}
        <div className="flex items-center gap-3 border-b border-[var(--cms-border)] px-4 py-3.5 sm:px-5">
          {loading ? (
            <Loader2
              className="h-5 w-5 shrink-0 animate-spin text-[var(--cms-primary)]"
              aria-hidden="true"
            />
          ) : (
            <Search
              className="h-5 w-5 shrink-0 text-[var(--cms-text-muted)]"
              aria-hidden="true"
            />
          )}
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={
              isArabic
                ? "ابحث عن مقال أو موضوع أو كاتب..."
                : "Search articles, topics, or keywords..."
            }
            dir="auto"
            className="w-full bg-transparent text-base text-[var(--cms-text)] placeholder:text-[var(--cms-text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded-lg p-1 text-[var(--cms-text-muted)] transition hover:bg-[var(--cms-surface-muted)] hover:text-[var(--cms-text)]"
              aria-label={isArabic ? "مسح البحث" : "Clear search"}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={closeModal}
            className="shrink-0 rounded-lg border border-[var(--cms-border)] bg-[var(--cms-surface-muted)] px-2 py-1 text-[11px] font-semibold text-[var(--cms-text-muted)] transition hover:text-[var(--cms-text)]"
          >
            ESC
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {query.trim().length === 0 && recent.length > 0 && (
            <div className="mb-4 px-1">
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold tracking-wider text-[var(--cms-text-muted)] uppercase">
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  {isArabic ? "عمليات بحث أخيرة" : "Recent searches"}
                </span>
                <button
                  type="button"
                  onClick={clearRecent}
                  className="font-semibold text-[var(--cms-primary)] hover:underline"
                >
                  {isArabic ? "مسح" : "Clear"}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/70 px-3 py-1 text-xs font-medium text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mb-2 flex items-center justify-between px-1 text-[11px] font-bold tracking-wider text-[var(--cms-text-muted)] uppercase">
            <span className="inline-flex items-center gap-1.5">
              {mode === "trending" ? (
                <TrendingUp className="h-3.5 w-3.5 text-[var(--cms-primary)]" aria-hidden="true" />
              ) : (
                <Search className="h-3.5 w-3.5 text-[var(--cms-primary)]" aria-hidden="true" />
              )}
              {mode === "trending"
                ? t.trendingNow
                : isArabic
                  ? "نتائج البحث"
                  : "Search Results"}
            </span>
            {query.trim() && (
              <Link
                to={`/search?q=${encodeURIComponent(query.trim())}`}
                onClick={() => {
                  setRecent(saveRecentSearch(query));
                  closeModal();
                }}
                className="font-semibold text-[var(--cms-primary)] normal-case hover:underline"
              >
                {isArabic ? "عرض كل النتائج" : "Full search page"}
              </Link>
            )}
          </div>

          {items.length === 0 && !loading ? (
            <div className="rounded-xl border border-dashed border-[var(--cms-border)] px-4 py-10 text-center text-sm text-[var(--cms-text-muted)]">
              {isArabic
                ? `لا توجد نتائج مطابقة لـ "${query.trim()}"`
                : `No stories matched "${query.trim()}". Try another keyword.`}
            </div>
          ) : (
            <ul className="space-y-1">
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <Link
                      to={`/article/${item.slug}`}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        if (query.trim()) {
                          setRecent(saveRecentSearch(query));
                        }
                        closeModal();
                      }}
                      className={`flex items-center gap-3.5 rounded-xl p-2.5 transition ${
                        isActive
                          ? "bg-[var(--cms-primary)]/10 text-[var(--cms-text)]"
                          : "hover:bg-[var(--cms-surface-muted)]"
                      }`}
                    >
                      <div className="h-11 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--cms-surface-muted)]">
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {item.categoryName && (
                            <span className="rounded-full bg-[var(--cms-surface-muted)] px-2 py-0.5 font-bold text-[var(--cms-primary)]">
                              {item.categoryName}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[var(--cms-text-muted)]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {t.minShort(item.readingTimeMin)}
                          </span>
                        </div>
                        <div
                          dir="auto"
                          className="mt-0.5 truncate font-display text-sm font-bold text-[var(--cms-text)]"
                        >
                          {item.title}
                        </div>
                      </div>
                      {isActive && (
                        <CornerDownLeft
                          className="hidden h-4 w-4 shrink-0 text-[var(--cms-primary)] sm:block"
                          aria-hidden="true"
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 px-4 py-2.5 text-[11px] text-[var(--cms-text-muted)] sm:px-5">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="rounded border border-[var(--cms-border)] bg-[var(--cms-surface)] px-1.5 py-0.5 font-sans font-semibold text-[var(--cms-text)]">
                ↑↓
              </kbd>{" "}
              {isArabic ? "للتنقل" : "Navigate"}
            </span>
            <span>
              <kbd className="rounded border border-[var(--cms-border)] bg-[var(--cms-surface)] px-1.5 py-0.5 font-sans font-semibold text-[var(--cms-text)]">
                ↵
              </kbd>{" "}
              {isArabic ? "للقراءة" : "Open"}
            </span>
            <span>
              <kbd className="rounded border border-[var(--cms-border)] bg-[var(--cms-surface)] px-1.5 py-0.5 font-sans font-semibold text-[var(--cms-text)]">
                ESC
              </kbd>{" "}
              {isArabic ? "للإغلاق" : "Close"}
            </span>
          </div>
          <span className="hidden font-medium sm:inline">
            {isArabic ? "بحث فوري عبر FTS5" : "Instant Edge FTS5 Search"}
          </span>
        </div>
      </div>
    </div>
  );
}
