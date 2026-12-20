import { Headphones, Pause, Play, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isArabicText } from "~/lib/i18n";

interface AudioArticlePlayerProps {
  title: string;
  subtitle?: string | null;
  contentHtml: string;
  locale: string;
}

const RATES = [1, 1.25, 1.5, 2] as const;
type PlaybackRate = (typeof RATES)[number];

function stripHtmlToText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|h1|h2|h3|h4|h5|h6|li|blockquote|div)>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoChunks(text: string, maxLen = 220): string[] {
  if (!text) return [];
  const sentences = text
    .split(/(?<=[.!?؟۔؛:])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = "";

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (buffer) {
        chunks.push(buffer);
        buffer = "";
      }
      const words = sentence.split(/\s+/);
      let part = "";
      for (const word of words) {
        if ((part + " " + word).trim().length > maxLen) {
          if (part) chunks.push(part);
          part = word;
        } else {
          part = (part + " " + word).trim();
        }
      }
      if (part) chunks.push(part);
      continue;
    }

    if ((buffer + " " + sentence).trim().length > maxLen) {
      if (buffer) chunks.push(buffer);
      buffer = sentence;
    } else {
      buffer = (buffer + " " + sentence).trim();
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

export function AudioArticlePlayer({
  title,
  subtitle,
  contentHtml,
  locale,
}: AudioArticlePlayerProps) {
  const [supported, setSupported] = useState(false);
  const [playState, setPlayState] = useState<"idle" | "playing" | "paused">("idle");
  const [chunkIndex, setChunkIndex] = useState(0);
  const [rate, setRate] = useState<PlaybackRate>(1);

  const sessionRef = useRef(0);
  const playStateRef = useRef<"idle" | "playing" | "paused">("idle");
  const chunkIndexRef = useRef(0);
  const rateRef = useRef<PlaybackRate>(1);

  const speakArabic = useMemo(
    () => isArabicText(title) || locale.startsWith("ar"),
    [title, locale],
  );
  const isUiArabic = locale.startsWith("ar");

  const chunks = useMemo(() => {
    const body = stripHtmlToText(contentHtml);
    const intro = [title.trim(), subtitle?.trim() ?? ""].filter(Boolean).join(". ");
    const combined = [intro, body].filter(Boolean).join(". ");
    return splitIntoChunks(combined, 220);
  }, [title, subtitle, contentHtml]);

  const estimatedMinutes = useMemo(() => {
    const words = chunks.join(" ").split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 160 / rate));
  }, [chunks, rate]);

  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  useEffect(() => {
    const hasSpeech =
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      "SpeechSynthesisUtterance" in window;
    setSupported(hasSpeech);
  }, []);

  const stopPlayback = useCallback(() => {
    sessionRef.current += 1;
    playStateRef.current = "idle";
    chunkIndexRef.current = 0;
    setPlayState("idle");
    setChunkIndex(0);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [title]);

  const speakFromChunk = useCallback(
    (startIndex: number) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (chunks.length === 0) return;

      const synth = window.speechSynthesis;
      synth.cancel();

      const runId = ++sessionRef.current;
      playStateRef.current = "playing";
      setPlayState("playing");

      const voices = synth.getVoices();
      const targetPrefix = speakArabic ? "ar" : "en";
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix)) ?? null;

      const playNext = (idx: number) => {
        if (sessionRef.current !== runId) return;
        if (idx >= chunks.length) {
          playStateRef.current = "idle";
          chunkIndexRef.current = 0;
          setPlayState("idle");
          setChunkIndex(0);
          return;
        }

        chunkIndexRef.current = idx;
        setChunkIndex(idx);

        const utterance = new SpeechSynthesisUtterance(chunks[idx]!);
        utterance.lang = speakArabic ? "ar-SA" : "en-US";
        utterance.rate = rateRef.current;
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.onend = () => {
          if (sessionRef.current !== runId) return;
          playNext(idx + 1);
        };
        utterance.onerror = () => {
          if (sessionRef.current !== runId) return;
          playStateRef.current = "idle";
          setPlayState("idle");
        };

        synth.speak(utterance);
      };

      playNext(startIndex);
    },
    [chunks, speakArabic],
  );

  function handlePlayPause() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;

    if (playState === "idle") {
      speakFromChunk(0);
      return;
    }

    if (playState === "playing") {
      synth.pause();
      playStateRef.current = "paused";
      setPlayState("paused");
      return;
    }

    if (playState === "paused") {
      if (synth.paused) {
        synth.resume();
        playStateRef.current = "playing";
        setPlayState("playing");
      } else {
        speakFromChunk(chunkIndexRef.current);
      }
    }
  }

  function handleCycleRate() {
    const currentIdx = RATES.indexOf(rate);
    const nextRate = RATES[(currentIdx + 1) % RATES.length]!;
    setRate(nextRate);
    rateRef.current = nextRate;

    if (playStateRef.current === "playing") {
      speakFromChunk(chunkIndexRef.current);
    }
  }

  if (!supported || chunks.length === 0) return null;

  const progressPct =
    playState === "idle"
      ? 0
      : Math.min(100, Math.round(((chunkIndex + 1) / Math.max(1, chunks.length)) * 100));

  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 px-4 py-3">
      <button
        type="button"
        onClick={handlePlayPause}
        aria-label={
          playState === "playing"
            ? isUiArabic
              ? "إيقاف القراءة مؤقتاً"
              : "Pause audio"
            : isUiArabic
              ? "استمع إلى المقال"
              : "Listen to article"
        }
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--cms-primary)] text-white shadow-xs transition hover:opacity-90"
      >
        {playState === "playing" ? (
          <Pause className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4 translate-x-[0.5px]" aria-hidden="true" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-display font-bold text-[var(--cms-text)]">
            <Headphones className="h-3.5 w-3.5 text-[var(--cms-primary)]" aria-hidden="true" />
            <span>
              {isUiArabic ? "استمع إلى المقال" : "Listen to this story"}
            </span>
          </span>
          <span className="text-[11px] font-medium text-[var(--cms-text-muted)] tabular-nums">
            {playState === "idle"
              ? isUiArabic
                ? `~${estimatedMinutes} د`
                : `~${estimatedMinutes} min`
              : `${progressPct}%`}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cms-border)]/70">
          <div
            className="h-full rounded-full bg-[var(--cms-primary)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={handleCycleRate}
          aria-label={isUiArabic ? "سرعة القراءة" : "Playback speed"}
          className="rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--cms-text)] tabular-nums transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
        >
          {rate}×
        </button>
        {playState !== "idle" && (
          <button
            type="button"
            onClick={stopPlayback}
            aria-label={isUiArabic ? "إيقاف" : "Stop audio"}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] text-[var(--cms-text-muted)] transition hover:border-rose-400 hover:text-rose-600"
          >
            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
