import { Languages, Loader2, Pin, Plus, Radio, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import type { LiveBlogPayload } from "~/routes/api.live-updates";

interface AiCopilotCardProps {
  title: string;
  contentHtml: string;
  onApplyTitle: (next: string) => void;
  onApplyExcerpt: (next: string) => void;
}

export function AiCopilotCard({
  title,
  contentHtml,
  onApplyTitle,
  onApplyExcerpt,
}: AiCopilotCardProps) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [headlines, setHeadlines] = useState<string[]>([]);
  const [translation, setTranslation] = useState<{
    title: string;
    excerpt: string;
  } | null>(null);

  const plainText = contentHtml.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  async function runAi(
    action: "headlines" | "in_brief" | "translate",
    targetLang?: "en" | "ar",
  ) {
    setLoading(action);
    setError(null);
    try {
      const res = await fetch("/api/admin/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          title,
          contentText: plainText,
          targetLang,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        headlines?: string[];
        summary?: string;
        translation?: { title: string; excerpt: string };
      };
      if (!res.ok) {
        setError(payload.error ?? "AI request failed.");
        return;
      }
      if (action === "headlines" && Array.isArray(payload.headlines)) {
        setHeadlines(payload.headlines);
      } else if (action === "in_brief" && payload.summary) {
        onApplyExcerpt(payload.summary);
      } else if (action === "translate" && payload.translation) {
        setTranslation(payload.translation);
      }
    } catch {
      setError("Network error while contacting Workers AI.");
    } finally {
      setLoading(null);
    }
  }

  const looksArabic = /[\u0600-\u06FF]/.test(title || plainText);

  return (
    <section className="space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-950">
          <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <span>Workers AI Copilot</span>
        </h2>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
          Edge AI
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        <button
          type="button"
          disabled={loading !== null}
          onClick={() => void runAi("headlines")}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-semibold text-zinc-800 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
        >
          {loading === "headlines" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          )}
          <span>Headlines</span>
        </button>

        <button
          type="button"
          disabled={loading !== null}
          onClick={() => void runAi("in_brief")}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-semibold text-zinc-800 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
        >
          {loading === "in_brief" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
          )}
          <span>In-Brief</span>
        </button>

        <button
          type="button"
          disabled={loading !== null}
          onClick={() => void runAi("translate", looksArabic ? "en" : "ar")}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-semibold text-zinc-800 hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
        >
          {loading === "translate" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Languages className="h-3.5 w-3.5 text-indigo-600" />
          )}
          <span>{looksArabic ? "→ EN" : "→ AR"}</span>
        </button>
      </div>

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}

      {headlines.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-zinc-600">
            Click a headline to apply:
          </div>
          {headlines.map((h, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onApplyTitle(h)}
              className="block w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-start text-xs font-medium text-zinc-800 hover:border-indigo-400 hover:bg-indigo-50/50"
            >
              {h}
            </button>
          ))}
        </div>
      )}

      {translation && (
        <div className="space-y-1.5 rounded-lg border border-zinc-200 bg-white p-2.5 text-xs">
          <div className="font-semibold text-zinc-700">Translated Draft:</div>
          {translation.title && (
            <div dir="auto" className="font-bold text-zinc-900">
              {translation.title}
            </div>
          )}
          {translation.excerpt && (
            <div dir="auto" className="text-zinc-600">
              {translation.excerpt}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (translation.title) onApplyTitle(translation.title);
              if (translation.excerpt) onApplyExcerpt(translation.excerpt);
            }}
            className="mt-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
          >
            Apply Translation
          </button>
        </div>
      )}
    </section>
  );
}

export function LiveBlogPanel({
  articleId,
  initialData,
}: {
  articleId: number;
  initialData: LiveBlogPayload;
}) {
  const [liveData, setLiveData] = useState<LiveBlogPayload>(initialData);
  const [updateTitle, setUpdateTitle] = useState("");
  const [updateBody, setUpdateBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);

  async function callLiveApi(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch("/api/live-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articleId, ...payload }),
      });
      if (res.ok) {
        const next = (await res.json()) as LiveBlogPayload;
        setLiveData({
          enabled: Boolean(next.enabled),
          updates: Array.isArray(next.updates) ? next.updates : [],
        });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-rose-200/80 bg-rose-50/30 p-5 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-950">
          <Radio className="h-4 w-4 text-rose-600" aria-hidden="true" />
          <span>Live Blog Coverage</span>
        </h2>
        <button
          type="button"
          disabled={busy}
          onClick={() => void callLiveApi({ intent: "toggle", enabled: !liveData.enabled })}
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
            liveData.enabled
              ? "bg-rose-600 text-white"
              : "border border-zinc-300 bg-white text-zinc-600"
          }`}
        >
          {liveData.enabled ? "LIVE ON" : "OFF"}
        </button>
      </div>

      <div className="space-y-2">
        <input
          type="text"
          value={updateTitle}
          onChange={(e) => setUpdateTitle(e.target.value)}
          placeholder="Update headline..."
          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
        />
        <textarea
          rows={2}
          value={updateBody}
          onChange={(e) => setUpdateBody(e.target.value)}
          placeholder="Live dispatch details..."
          className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
        />
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
            />
            <span>Pin update</span>
          </label>
          <button
            type="button"
            disabled={busy || (!updateTitle.trim() && !updateBody.trim())}
            onClick={async () => {
              await callLiveApi({
                intent: "add",
                title: updateTitle,
                body: updateBody,
                pinned,
              });
              setUpdateTitle("");
              setUpdateBody("");
              setPinned(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Post Update</span>
          </button>
        </div>
      </div>

      {liveData.updates.length > 0 && (
        <div className="max-h-48 space-y-2 overflow-y-auto pt-1">
          {liveData.updates.map((u) => (
            <div
              key={u.id}
              className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-zinc-900">
                  {u.title || u.body}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {new Date(u.createdAt).toLocaleTimeString()}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void callLiveApi({ intent: "pin", updateId: u.id })}
                  className={`rounded p-1 ${
                    u.pinned ? "bg-rose-100 text-rose-700" : "text-zinc-400 hover:text-zinc-700"
                  }`}
                  aria-label="Toggle pin"
                >
                  <Pin className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => void callLiveApi({ intent: "delete", updateId: u.id })}
                  className="rounded p-1 text-zinc-400 hover:text-red-600"
                  aria-label="Delete update"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
