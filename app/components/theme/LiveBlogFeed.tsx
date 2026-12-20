import { Pin, Radio, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { LiveBlogPayload } from "~/routes/api.live-updates";

interface LiveBlogFeedProps {
  articleId: number;
  initialData: LiveBlogPayload;
  locale: string;
}

function formatLiveTime(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale.startsWith("ar") ? "ar-EG" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(d);
}

export function LiveBlogFeed({
  articleId,
  initialData,
  locale,
}: LiveBlogFeedProps) {
  const [data, setData] = useState<LiveBlogPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const isArabic = locale.startsWith("ar");

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/live-updates?articleId=${articleId}`);
      if (res.ok) {
        const payload = (await res.json()) as LiveBlogPayload;
        setData({
          enabled: Boolean(payload.enabled),
          updates: Array.isArray(payload.updates) ? payload.updates : [],
        });
      }
    } catch {
      // Ignore transient polling errors.
    } finally {
      setRefreshing(false);
    }
  }, [articleId]);

  useEffect(() => {
    if (!data.enabled) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [data.enabled, refresh]);

  if (!data.enabled && data.updates.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={isArabic ? "تغطية مباشرة" : "Live Coverage"}
      className="mt-7 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-5 dark:border-rose-900/50 dark:bg-rose-950/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200/60 pb-3 dark:border-rose-900/40">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
            <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" />
            {isArabic ? "تغطية مباشرة" : "LIVE"}
          </span>
          <span className="text-xs font-medium text-[var(--cms-text-muted)]">
            {isArabic
              ? "تحديث تلقائي كل 15 ثانية"
              : "Auto-refreshes every 15s"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3 py-1 text-xs font-semibold text-[var(--cms-text)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>{isArabic ? "تحديث" : "Refresh"}</span>
        </button>
      </div>

      {data.updates.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--cms-text-muted)]">
          {isArabic
            ? "التغطية المباشرة مفعّلة. ستظهر التحديثات هنا فور نشرها."
            : "Live coverage is active. Updates will appear here as they break."}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {data.updates.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-4 ${
                item.pinned
                  ? "border-rose-300 bg-[var(--cms-surface)] shadow-xs"
                  : "border-[var(--cms-border)] bg-[var(--cms-surface)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--cms-text-muted)]">
                <div className="flex items-center gap-2">
                  {item.pinned && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-bold text-rose-700">
                      <Pin className="h-3 w-3" aria-hidden="true" />
                      {isArabic ? "مثبّت" : "Pinned"}
                    </span>
                  )}
                  <time suppressHydrationWarning className="font-semibold">
                    {formatLiveTime(item.createdAt, locale)}
                  </time>
                </div>
                <span className="font-medium capitalize">{item.authorName}</span>
              </div>

              {item.title && (
                <h3
                  dir="auto"
                  className="mt-2 font-display text-base font-bold text-[var(--cms-text)]"
                >
                  {item.title}
                </h3>
              )}
              {item.body && (
                <p
                  dir="auto"
                  className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[var(--cms-text)]"
                >
                  {item.body}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
