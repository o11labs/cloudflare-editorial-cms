import { BarChart2, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";

interface ReaderPollCardProps {
  pollId: string;
  question: string;
  options: string[];
  locale: string;
}

export function ReaderPollCard({
  pollId,
  question,
  options,
  locale,
}: ReaderPollCardProps) {
  const isArabic = locale.startsWith("ar");
  const storageKey = `cms_poll_voted_${pollId}`;
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [votedIndex, setVotedIndex] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved !== null && /^\d+$/.test(saved)) {
        setVotedIndex(Number.parseInt(saved, 10));
      }
    } catch {
      // Ignore storage access errors.
    }

    fetch(`/api/polls?id=${encodeURIComponent(pollId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        const data = payload as {
          counts?: Record<string, number>;
          total?: number;
        } | null;
        if (data?.counts) {
          setCounts(data.counts);
          setTotal(Number(data.total ?? 0));
        }
      })
      .catch(() => {
        // Ignore network errors.
      });
  }, [pollId, storageKey]);

  async function handleVote(idx: number) {
    if (submitting || votedIndex !== null) return;
    setSubmitting(true);
    setVotedIndex(idx);
    setCounts((prev) => ({
      ...prev,
      [String(idx)]: (prev[String(idx)] ?? 0) + 1,
    }));
    setTotal((t) => t + 1);

    try {
      window.localStorage.setItem(storageKey, String(idx));
    } catch {
      // Ignore storage access errors.
    }

    try {
      const res = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId, optionIndex: idx }),
      });
      if (res.ok) {
        const payload = (await res.json()) as {
          counts?: Record<string, number>;
          total?: number;
        };
        if (payload.counts) {
          setCounts(payload.counts);
          setTotal(Number(payload.total ?? 0));
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!question.trim() || options.length < 2) return null;

  return (
    <section className="rounded-3xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-6 shadow-xs sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cms-primary)]/10 px-3 py-1 text-[11px] font-bold text-[var(--cms-primary)] uppercase">
          <BarChart2 className="h-3.5 w-3.5" aria-hidden="true" />
          {isArabic ? "استطلاع القراء" : "Reader Poll"}
        </span>
        <span className="text-xs font-medium text-[var(--cms-text-muted)] tabular-nums">
          {isArabic ? `${total} صوت` : `${total} votes`}
        </span>
      </div>

      <h2
        dir="auto"
        className="mt-3 font-display text-lg font-extrabold tracking-tight text-[var(--cms-text)] sm:text-xl"
      >
        {question}
      </h2>

      <div className="mt-4 space-y-2.5">
        {options.map((option, idx) => {
          const count = counts[String(idx)] ?? 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          const isChosen = votedIndex === idx;
          const showResults = votedIndex !== null;

          return (
            <button
              key={idx}
              type="button"
              disabled={showResults || submitting}
              onClick={() => void handleVote(idx)}
              className={`relative w-full overflow-hidden rounded-xl border px-4 py-3 text-start text-sm font-semibold transition ${
                isChosen
                  ? "border-[var(--cms-primary)] bg-[var(--cms-primary)]/5 text-[var(--cms-text)]"
                  : "border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/50 text-[var(--cms-text)] hover:border-[var(--cms-primary)]/40"
              }`}
            >
              {showResults && (
                <div
                  className="pointer-events-none absolute inset-y-0 start-0 bg-[var(--cms-primary)]/10 transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              )}
              <div className="relative flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  {isChosen && (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[var(--cms-primary)]"
                      aria-hidden="true"
                    />
                  )}
                  <span dir="auto">{option}</span>
                </span>
                {showResults && (
                  <span className="shrink-0 text-xs font-bold text-[var(--cms-primary)] tabular-nums">
                    {pct}%
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
