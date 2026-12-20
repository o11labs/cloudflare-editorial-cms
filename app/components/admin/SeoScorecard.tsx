import { AlertCircle, CheckCircle2, Gauge } from "lucide-react";
import { useMemo } from "react";

interface SeoScorecardProps {
  title: string;
  subtitle: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  contentHtml: string;
  hasCoverOrVideo: boolean;
}

interface CheckItem {
  label: string;
  detail: string;
  points: number;
  maxPoints: number;
}

export function SeoScorecard({
  title,
  subtitle,
  excerpt,
  seoTitle,
  seoDescription,
  contentHtml,
  hasCoverOrVideo,
}: SeoScorecardProps) {
  const analysis = useMemo(() => {
    const headline = (seoTitle || title).trim();
    const metaDesc = (seoDescription || excerpt).trim();
    const standfirst = subtitle.trim();
    const plainText = contentHtml
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const wordCount = plainText ? plainText.split(/\s+/).length : 0;
    const readMin = Math.max(1, Math.ceil(wordCount / 200));
    const hasSubheadings = /<h[23]\b/i.test(contentHtml);

    const headlinePts =
      headline.length >= 35 && headline.length <= 75
        ? 20
        : headline.length >= 15 && headline.length <= 95
          ? 10
          : 0;

    const metaPts =
      metaDesc.length >= 80 && metaDesc.length <= 170
        ? 20
        : metaDesc.length >= 40
          ? 10
          : 0;

    const subtitlePts = standfirst.length >= 20 ? 15 : 0;

    const depthPts = wordCount >= 250 ? 20 : wordCount >= 100 ? 10 : 0;

    const structurePts = hasSubheadings ? 15 : 0;

    const mediaPts = hasCoverOrVideo ? 10 : 0;

    const checks: CheckItem[] = [
      {
        label: "Headline length",
        detail: `${headline.length} chars (target 35–75)`,
        points: headlinePts,
        maxPoints: 20,
      },
      {
        label: "Meta description",
        detail: `${metaDesc.length} chars (target 80–170)`,
        points: metaPts,
        maxPoints: 20,
      },
      {
        label: "Subtitle / standfirst",
        detail:
          standfirst.length >= 20
            ? `${standfirst.length} chars`
            : "Add 20+ char standfirst",
        points: subtitlePts,
        maxPoints: 15,
      },
      {
        label: "Word count depth",
        detail: `${wordCount} words (~${readMin} min)`,
        points: depthPts,
        maxPoints: 20,
      },
      {
        label: "Subheading hierarchy",
        detail: hasSubheadings ? "H2/H3 structure found" : "Add H2 or H3 headings",
        points: structurePts,
        maxPoints: 15,
      },
      {
        label: "Visual lead",
        detail: hasCoverOrVideo
          ? "Cover image or video set"
          : "Attach cover media or video",
        points: mediaPts,
        maxPoints: 10,
      },
    ];

    const score = checks.reduce((sum, c) => sum + c.points, 0);
    return { score, checks, wordCount, readMin };
  }, [title, subtitle, excerpt, seoTitle, seoDescription, contentHtml, hasCoverOrVideo]);

  const tone =
    analysis.score >= 80
      ? {
          badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
          bar: "bg-emerald-500",
          label: "Strong",
        }
      : analysis.score >= 55
        ? {
            badge: "bg-amber-50 text-amber-700 border-amber-200",
            bar: "bg-amber-500",
            label: "Good",
          }
        : {
            badge: "bg-rose-50 text-rose-700 border-rose-200",
            bar: "bg-rose-500",
            label: "Needs work",
          };

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
          <Gauge className="h-3.5 w-3.5 text-zinc-600" aria-hidden="true" />
          <span>Live SEO &amp; Readability</span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums ${tone.badge}`}
        >
          {analysis.score}/100 · {tone.label}
        </span>
      </div>

      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
        <div
          className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
          style={{ width: `${analysis.score}%` }}
        />
      </div>

      <ul className="mt-3 space-y-1.5">
        {analysis.checks.map((check) => {
          const ok = check.points === check.maxPoints;
          return (
            <li
              key={check.label}
              className="flex items-start justify-between gap-2 text-[11px]"
            >
              <span className="inline-flex items-start gap-1.5 font-medium text-zinc-700">
                {ok ? (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                    aria-hidden="true"
                  />
                )}
                <span>{check.label}</span>
              </span>
              <span className="text-end text-zinc-500 tabular-nums">
                {check.detail}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
