export const POST_FORMATS = [
  "article",
  "opinion-essay",
  "video-report",
  "gallery",
  "review-scorecard",
  "live-blog",
] as const;
export type PostFormat = (typeof POST_FORMATS)[number];

export const POST_HEADER_TYPES = [
  "standard",
  "full-bleed-hero",
  "split-editorial",
  "minimal-centered",
  "dark-cinema",
] as const;
export type PostHeaderType = (typeof POST_HEADER_TYPES)[number];

export interface ArticleDisplayMeta {
  postFormat: PostFormat;
  postHeader: PostHeaderType;
  reviewScore: number | null;
  reviewPros: string[];
  reviewCons: string[];
}

export const DEFAULT_ARTICLE_DISPLAY_META: ArticleDisplayMeta = {
  postFormat: "article",
  postHeader: "standard",
  reviewScore: null,
  reviewPros: [],
  reviewCons: [],
};

export const POST_FORMAT_LABELS: Record<
  PostFormat,
  { en: string; ar: string; description: string }
> = {
  article: {
    en: "Standard Article",
    ar: "مقال إخباري",
    description: "Classic newsroom report or feature story",
  },
  "opinion-essay": {
    en: "Opinion & Analysis",
    ar: "رأي وتحليل",
    description: "Editorial column with prominent author focus",
  },
  "video-report": {
    en: "Video Report",
    ar: "تقرير مصور",
    description: "Broadcast-first story highlighting embedded video",
  },
  gallery: {
    en: "Photo Essay",
    ar: "قصة مصورة",
    description: "Visual journalism showcase",
  },
  "review-scorecard": {
    en: "Review & Scorecard",
    ar: "مراجعة وتقييم",
    description: "Includes 0–10 editorial rating, pros, and cons",
  },
  "live-blog": {
    en: "Live Coverage",
    ar: "تغطية مباشرة",
    description: "Breaking timeline with auto-refreshing updates",
  },
};

export const POST_HEADER_LABELS: Record<
  PostHeaderType,
  { en: string; description: string }
> = {
  standard: {
    en: "Classic Magazine",
    description: "Clean headline & utility bar above full-width media",
  },
  "full-bleed-hero": {
    en: "Full-Bleed Hero",
    description: "Edge-to-edge cover photo with headline overlay",
  },
  "split-editorial": {
    en: "Split Editorial (50/50)",
    description: "Headline & byline beside a 4:3 lead photograph",
  },
  "minimal-centered": {
    en: "Minimal Centered Essay",
    description: "Focused centered typography for longform reading",
  },
  "dark-cinema": {
    en: "Dark Cinema Header",
    description: "High-contrast slate theatre header for video & features",
  },
};

function displayMetaKey(articleId: number): string {
  return `article:display:${articleId}`;
}

export function normalizeDisplayMeta(
  raw: Partial<ArticleDisplayMeta> | null | undefined,
): ArticleDisplayMeta {
  const postFormat =
    raw?.postFormat && (POST_FORMATS as readonly string[]).includes(raw.postFormat)
      ? (raw.postFormat as PostFormat)
      : "article";
  const postHeader =
    raw?.postHeader &&
    (POST_HEADER_TYPES as readonly string[]).includes(raw.postHeader)
      ? (raw.postHeader as PostHeaderType)
      : "standard";

  const rawScore = raw?.reviewScore;
  const reviewScore =
    typeof rawScore === "number" && Number.isFinite(rawScore)
      ? Math.min(10, Math.max(0, Math.round(rawScore * 10) / 10))
      : null;

  const reviewPros = Array.isArray(raw?.reviewPros)
    ? raw.reviewPros
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .slice(0, 8)
    : [];

  const reviewCons = Array.isArray(raw?.reviewCons)
    ? raw.reviewCons
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .slice(0, 8)
    : [];

  return {
    postFormat,
    postHeader,
    reviewScore,
    reviewPros,
    reviewCons,
  };
}

export async function readArticleDisplayMeta(
  kv: KVNamespace,
  articleId: number,
): Promise<ArticleDisplayMeta> {
  const raw = await kv.get(displayMetaKey(articleId));
  if (!raw) return { ...DEFAULT_ARTICLE_DISPLAY_META };
  try {
    return normalizeDisplayMeta(JSON.parse(raw) as Partial<ArticleDisplayMeta>);
  } catch {
    return { ...DEFAULT_ARTICLE_DISPLAY_META };
  }
}

export async function writeArticleDisplayMeta(
  kv: KVNamespace,
  articleId: number,
  meta: Partial<ArticleDisplayMeta>,
): Promise<ArticleDisplayMeta> {
  const normalized = normalizeDisplayMeta(meta);
  await kv.put(displayMetaKey(articleId), JSON.stringify(normalized));
  return normalized;
}
