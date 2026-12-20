import { Award, Flame, Lightbulb } from "lucide-react";
import { useEffect, useState } from "react";
import type {
  ReactionCounts,
  ReactionType,
} from "~/routes/api.articles.$id.reactions";

interface StoryReactionsBarProps {
  articleId: number;
  locale: string;
}

const ITEMS: Array<{
  type: ReactionType;
  en: string;
  ar: string;
  activeClass: string;
  Icon: typeof Lightbulb;
}> = [
  {
    type: "insightful",
    en: "Insightful",
    ar: "تحليل عميق",
    activeClass:
      "border-amber-400/70 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
    Icon: Lightbulb,
  },
  {
    type: "important",
    en: "Important",
    ar: "مهم",
    activeClass:
      "border-rose-400/70 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
    Icon: Flame,
  },
  {
    type: "wellReported",
    en: "Well-Reported",
    ar: "تقرير متقن",
    activeClass:
      "border-blue-400/70 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
    Icon: Award,
  },
];

export function StoryReactionsBar({
  articleId,
  locale,
}: StoryReactionsBarProps) {
  const isArabic = locale.startsWith("ar");
  const storageKey = `cms_reactions_${articleId}`;
  const [counts, setCounts] = useState<ReactionCounts>({
    insightful: 0,
    important: 0,
    wellReported: 0,
  });
  const [active, setActive] = useState<ReactionType[]>([]);
  const [pendingType, setPendingType] = useState<ReactionType | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setActive(parsed.filter((v): v is ReactionType => typeof v === "string"));
        }
      }
    } catch {
      // Ignore storage access errors.
    }

    fetch(`/api/articles/${articleId}/reactions`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        const data = payload as { counts?: ReactionCounts } | null;
        if (data?.counts) {
          setCounts(data.counts);
        }
      })
      .catch(() => {
        // Ignore network errors.
      });
  }, [articleId, storageKey]);

  async function handleToggle(type: ReactionType) {
    if (pendingType === type) return;
    const isActive = active.includes(type);
    const delta: 1 | -1 = isActive ? -1 : 1;

    const nextActive = isActive
      ? active.filter((item) => item !== type)
      : [...active, type];
    setActive(nextActive);
    setCounts((prev) => ({
      ...prev,
      [type]: Math.max(0, (prev[type] ?? 0) + delta),
    }));

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nextActive));
    } catch {
      // Ignore storage access errors.
    }

    setPendingType(type);
    try {
      const res = await fetch(`/api/articles/${articleId}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, delta }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { counts?: ReactionCounts };
        if (payload.counts) {
          setCounts(payload.counts);
        }
      }
    } catch {
      // Keep optimistic state on transient error.
    } finally {
      setPendingType(null);
    }
  }

  return (
    <div className="mt-10 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/40 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-bold tracking-wider text-[var(--cms-text-muted)] uppercase">
          {isArabic ? "قيّم هذا التقرير" : "Reader Reactions"}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ITEMS.map(({ type, en, ar, activeClass, Icon }) => {
            const isSelected = active.includes(type);
            const count = counts[type] ?? 0;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleToggle(type)}
                aria-pressed={isSelected}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? activeClass
                    : "border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text)] hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isArabic ? ar : en}</span>
                {count > 0 && (
                  <span className="ms-0.5 rounded-full bg-black/5 px-1.5 py-0.5 text-[11px] font-bold tabular-nums dark:bg-white/10">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
