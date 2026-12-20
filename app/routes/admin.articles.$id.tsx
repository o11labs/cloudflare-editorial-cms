import {
  ArrowLeft,
  Check,
  Columns2,
  ExternalLink,
  Eye,
  GitCompare,
  History,
  Image as ImageIcon,
  PenLine,
  RotateCcw,
  Save,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useSearchParams,
} from "react-router";
import {
  AiCopilotCard,
  LiveBlogPanel,
} from "~/components/admin/ArticleEditorTools";
import { MediaPickerModal } from "~/components/admin/MediaPickerModal";
import { RichEditor } from "~/components/admin/RichEditor";
import { SeoPreviewCard } from "~/components/admin/SeoPreviewCard";
import { SeoScorecard } from "~/components/admin/SeoScorecard";
import { ArticleView } from "~/components/theme/ArticleView";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import {
  articleStatuses,
  type ArticleStatus,
  type Media,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import {
  createPreviewToken,
  resolvePreviewSecret,
} from "~/lib/preview-token.server";
import {
  DEFAULT_ARTICLE_DISPLAY_META,
  POST_FORMAT_LABELS,
  POST_FORMATS,
  POST_HEADER_LABELS,
  POST_HEADER_TYPES,
  readArticleDisplayMeta,
  writeArticleDisplayMeta,
  type ArticleDisplayMeta,
  type PostFormat,
  type PostHeaderType,
} from "~/lib/post-formats";
import { readLiveBlog, type LiveBlogPayload } from "~/routes/api.live-updates";
import {
  createArticle,
  deleteArticle,
  getArticleById,
  listRevisions,
  restoreRevision,
  updateArticle,
  type ArticleDetail,
} from "~/services/articles.server";
import { listMedia } from "~/services/media.server";
import {
  getSiteSettings,
  listCategories,
  listTags,
} from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.articles.$id";

export function meta({ data: loaderData }: Route.MetaArgs) {
  const title = loaderData?.article?.title || "New Article";
  return [{ title: `${title} — Editorial Studio` }];
}

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toDatetimeLocalValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface TipTapNode {
  type?: string;
  text?: string;
  content?: TipTapNode[];
}

function collectNodeText(node: TipTapNode): string {
  if (typeof node.text === "string") return node.text;
  if (!Array.isArray(node.content)) return "";
  return node.content.map(collectNodeText).join("");
}

function extractParagraphsFromTipTapJson(rawJson: string): string[] {
  try {
    const doc = JSON.parse(rawJson) as TipTapNode;
    const blocks: string[] = [];
    const walk = (node: TipTapNode) => {
      if (
        node.type === "heading" ||
        node.type === "paragraph" ||
        node.type === "blockquote" ||
        node.type === "listItem"
      ) {
        const text = collectNodeText(node).replace(/\s+/g, " ").trim();
        if (text) blocks.push(text);
        return;
      }
      if (Array.isArray(node.content)) {
        for (const child of node.content) walk(child);
      }
    };
    walk(doc);
    return blocks;
  } catch {
    return [];
  }
}

interface DiffEntry {
  kind: "same" | "added" | "removed";
  text: string;
}

function diffParagraphLists(oldList: string[], newList: string[]): DiffEntry[] {
  const oldCounts = new Map<string, number>();
  for (const line of oldList) {
    oldCounts.set(line, (oldCounts.get(line) ?? 0) + 1);
  }
  const newCounts = new Map<string, number>();
  for (const line of newList) {
    newCounts.set(line, (newCounts.get(line) ?? 0) + 1);
  }

  const out: DiffEntry[] = [];
  const consumedNew = new Map<string, number>();

  for (const line of oldList) {
    const availableInNew = newCounts.get(line) ?? 0;
    const used = consumedNew.get(line) ?? 0;
    if (used < availableInNew) {
      consumedNew.set(line, used + 1);
      out.push({ kind: "same", text: line });
    } else {
      out.push({ kind: "removed", text: line });
    }
  }

  const consumedOld = new Map<string, number>();
  for (const line of newList) {
    const availableInOld = oldCounts.get(line) ?? 0;
    const used = consumedOld.get(line) ?? 0;
    if (used < availableInOld) {
      consumedOld.set(line, used + 1);
    } else {
      out.push({ kind: "added", text: line });
    }
  }

  return out;
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const rawId = params.id ?? "new";
  const isNew = rawId === "new";

  let article: ArticleDetail | null = null;
  let revisions: Awaited<ReturnType<typeof listRevisions>> = [];

  if (!isNew) {
    const id = Number.parseInt(rawId, 10);
    if (!Number.isFinite(id) || id <= 0) {
      throw new Response("Invalid article ID", { status: 400 });
    }
    article = await getArticleById(db, id);
    if (!article) {
      throw new Response("Article not found", { status: 404 });
    }
    if (user.role === "author" && article.authorId !== user.id) {
      throw new Response("Forbidden", { status: 403 });
    }
    revisions = await listRevisions(db, id);
  }

  const [categoryList, tagList, mediaList, rawSettings] = await Promise.all([
    listCategories(db),
    listTags(db),
    listMedia(db, 60, 0),
    getSiteSettings(db),
  ]);

  let previewPath: string | null = null;
  let initialLiveBlog: LiveBlogPayload = { enabled: false, updates: [] };
  let displayMeta: ArticleDisplayMeta = { ...DEFAULT_ARTICLE_DISPLAY_META };
  if (!isNew && article) {
    const secret = await resolvePreviewSecret(env);
    const token = await createPreviewToken(article.id, secret);
    previewPath = `/preview/${article.id}?token=${token}`;
    [initialLiveBlog, displayMeta] = await Promise.all([
      readLiveBlog(env.CACHE_KV, article.id),
      readArticleDisplayMeta(env.CACHE_KV, article.id),
    ]);
  }

  return {
    isNew,
    article,
    revisions,
    categories: categoryList,
    tags: tagList,
    mediaItems: mediaList,
    settings: normalizeSiteSettings(rawSettings),
    user,
    previewPath,
    initialLiveBlog,
    displayMeta,
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const rawId = params.id ?? "new";
  const isNew = rawId === "new";
  const articleId = isNew ? null : Number.parseInt(rawId, 10);

  if (!isNew && (!articleId || !Number.isFinite(articleId) || articleId <= 0)) {
    return new Response("Invalid article ID", { status: 400 });
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "save");

  if (intent === "restore_revision") {
    if (!articleId) {
      return new Response("Cannot restore revision for unsaved article", {
        status: 400,
      });
    }
    const existing = await getArticleById(db, articleId);
    if (!existing) {
      return new Response("Article not found", { status: 404 });
    }
    if (user.role === "author" && existing.authorId !== user.id) {
      return new Response("Forbidden", { status: 403 });
    }
    const revisionId = Number.parseInt(
      String(formData.get("revisionId") ?? ""),
      10,
    );
    if (!Number.isFinite(revisionId) || revisionId <= 0) {
      return data({ error: "Invalid revision ID." }, { status: 400 });
    }

    const restored = await restoreRevision(
      db,
      env.DB,
      articleId,
      revisionId,
      user.id,
    );
    await purgeContentCache(env.CACHE_KV, {
      articleSlugs: [existing.slug, restored.slug],
    });
    return redirect(`/admin/articles/${articleId}?restored=1`);
  }

  if (intent === "delete") {
    if (!articleId) {
      return redirect("/admin/articles");
    }
    const existing = await getArticleById(db, articleId);
    if (!existing) {
      return new Response("Article not found", { status: 404 });
    }
    if (user.role === "author" && existing.authorId !== user.id) {
      return new Response("Forbidden", { status: 403 });
    }
    await deleteArticle(db, env.DB, articleId);
    await purgeContentCache(env.CACHE_KV, { articleSlugs: [existing.slug] });
    return redirect("/admin/articles");
  }

  const rawStatus = String(formData.get("status") ?? "draft");
  const status: ArticleStatus = (articleStatuses as readonly string[]).includes(
    rawStatus,
  )
    ? (rawStatus as ArticleStatus)
    : "draft";

  if (
    user.role === "author" &&
    (status === "published" || status === "scheduled")
  ) {
    return new Response(
      "Forbidden: authors cannot publish or schedule articles directly",
      { status: 403 },
    );
  }

  const title = String(formData.get("title") ?? "").trim();
  if (!title) {
    return data({ error: "Article title is required." }, { status: 400 });
  }

  const slug = String(formData.get("slug") ?? "").trim();
  const subtitle = String(formData.get("subtitle") ?? "").trim() || null;
  const excerpt = String(formData.get("excerpt") ?? "").trim() || null;
  const contentJson =
    String(formData.get("contentJson") ?? "").trim() ||
    JSON.stringify({ type: "doc", content: [] });
  const contentHtml = String(formData.get("contentHtml") ?? "").trim() || "<p></p>";
  const primaryCategoryId = parseOptionalInt(formData.get("primaryCategoryId"));
  const categoryIds = formData
    .getAll("categoryIds")
    .map((v) => Number.parseInt(String(v), 10))
    .filter((id) => Number.isFinite(id) && id > 0);
  const tagIds = formData
    .getAll("tagIds")
    .map((v) => Number.parseInt(String(v), 10))
    .filter((id) => Number.isFinite(id) && id > 0);
  const coverMediaId = parseOptionalInt(formData.get("coverMediaId"));
  const scheduledAt = parseOptionalDate(formData.get("scheduledAt"));
  const isBreaking = formData.get("isBreaking") === "on";
  const isFeatured = formData.get("isFeatured") === "on";
  const videoUrl = String(formData.get("videoUrl") ?? "").trim() || null;
  const seoTitle = String(formData.get("seoTitle") ?? "").trim() || null;
  const seoDescription =
    String(formData.get("seoDescription") ?? "").trim() || null;
  const rawPostFormat = String(formData.get("postFormat") ?? "article");
  const rawPostHeader = String(formData.get("postHeader") ?? "standard");
  const rawReviewScore = String(formData.get("reviewScore") ?? "").trim();
  const parsedScore = rawReviewScore ? Number.parseFloat(rawReviewScore) : null;
  const reviewPros = String(formData.get("reviewPros") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  const reviewCons = String(formData.get("reviewCons") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  if (isNew) {
    const created = await createArticle(
      db,
      env.DB,
      {
        title,
        slug: slug || undefined,
        subtitle,
        excerpt,
        contentJson,
        contentHtml,
        coverMediaId,
        status,
        scheduledAt,
        primaryCategoryId,
        categoryIds,
        tagIds,
        isBreaking,
        isFeatured,
        videoUrl,
        seoTitle,
        seoDescription,
      },
      user.id,
    );

    await writeArticleDisplayMeta(env.CACHE_KV, created.id, {
      postFormat: rawPostFormat as PostFormat,
      postHeader: rawPostHeader as PostHeaderType,
      reviewScore: parsedScore,
      reviewPros,
      reviewCons,
    });
    await purgeContentCache(env.CACHE_KV, { articleSlugs: [created.slug] });
    return redirect(`/admin/articles/${created.id}`);
  }

  const existing = await getArticleById(db, articleId!);
  if (!existing) {
    return new Response("Article not found", { status: 404 });
  }
  if (user.role === "author" && existing.authorId !== user.id) {
    return new Response("Forbidden", { status: 403 });
  }

  const updated = await updateArticle(
    db,
    env.DB,
    articleId!,
    {
      title,
      slug: slug || undefined,
      subtitle,
      excerpt,
      contentJson,
      contentHtml,
      coverMediaId,
      status,
      scheduledAt,
      primaryCategoryId,
      categoryIds,
      tagIds,
      isBreaking,
      isFeatured,
      videoUrl,
      seoTitle,
      seoDescription,
    },
    user.id,
  );

  await writeArticleDisplayMeta(env.CACHE_KV, updated.id, {
    postFormat: rawPostFormat as PostFormat,
    postHeader: rawPostHeader as PostHeaderType,
    reviewScore: parsedScore,
    reviewPros,
    reviewCons,
  });

  await purgeContentCache(env.CACHE_KV, {
    articleSlugs: [existing.slug, updated.slug],
  });

  return redirect(`/admin/articles/${updated.id}?saved=1`);
}

export default function AdminArticleEditorPage() {
  const loaderData = useLoaderData<typeof loader>();
  const editorKey = `${loaderData.article?.id ?? "new"}-${loaderData.article?.updatedAt ? new Date(loaderData.article.updatedAt).getTime() : "0"}`;
  return <ArticleEditorContent key={editorKey} {...loaderData} />;
}

function ArticleEditorContent({
  isNew,
  article,
  revisions,
  categories,
  tags,
  mediaItems,
  settings,
  user,
  previewPath,
  initialLiveBlog,
  displayMeta: initialDisplayMeta,
}: Awaited<ReturnType<typeof loader>>) {
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();

  const isSaving = navigation.state === "submitting";
  const savedBanner = searchParams.get("saved") === "1";
  const restoredBanner = searchParams.get("restored") === "1";

  const [viewMode, setViewMode] = useState<"edit" | "split" | "preview">(
    "edit",
  );
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [compareRevId, setCompareRevId] = useState<number | null>(null);
  const [previewCopied, setPreviewCopied] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);

  const [title, setTitle] = useState(article?.title ?? "");
  const [slug, setSlug] = useState(article?.slug ?? "");
  const [subtitle, setSubtitle] = useState(article?.subtitle ?? "");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [contentJson, setContentJson] = useState(
    article?.contentJson ?? JSON.stringify({ type: "doc", content: [] }),
  );
  const [contentHtml, setContentHtml] = useState(
    article?.contentHtml ?? "<p></p>",
  );
  const [status, setStatus] = useState<ArticleStatus>(
    article?.status ?? "draft",
  );
  const [scheduledAt, setScheduledAt] = useState(
    toDatetimeLocalValue(article?.scheduledAt),
  );
  const [primaryCategoryId, setPrimaryCategoryId] = useState<number | "">(
    article?.primaryCategoryId ?? "",
  );
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>(
    article?.categories.map((c) => c.id) ?? [],
  );
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(
    article?.tags.map((t) => t.id) ?? [],
  );
  const [isBreaking, setIsBreaking] = useState(article?.isBreaking ?? false);
  const [isFeatured, setIsFeatured] = useState(article?.isFeatured ?? false);
  const [videoUrl, setVideoUrl] = useState(article?.videoUrl ?? "");
  const [coverMedia, setCoverMedia] = useState<Media | null>(
    article?.coverMedia ?? null,
  );
  const [seoTitle, setSeoTitle] = useState(article?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(
    article?.seoDescription ?? "",
  );
  const [postFormat, setPostFormat] = useState<PostFormat>(
    initialDisplayMeta.postFormat,
  );
  const [postHeader, setPostHeader] = useState<PostHeaderType>(
    initialDisplayMeta.postHeader,
  );
  const [reviewScore, setReviewScore] = useState<string>(
    initialDisplayMeta.reviewScore !== null
      ? String(initialDisplayMeta.reviewScore)
      : "",
  );
  const [reviewProsText, setReviewProsText] = useState<string>(
    initialDisplayMeta.reviewPros.join("\n"),
  );
  const [reviewConsText, setReviewConsText] = useState<string>(
    initialDisplayMeta.reviewCons.join("\n"),
  );

  const livePreviewArticle: ArticleDetail = useMemo(() => {
    const primaryCat =
      categories.find((c) => c.id === primaryCategoryId) ?? null;
    const matchedCats = categories.filter((c) =>
      selectedCategoryIds.includes(c.id),
    );
    const matchedTags = tags.filter((t) => selectedTagIds.includes(t.id));
    const wordCount = contentHtml
      .replace(/<[^>]*>/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    return {
      id: article?.id ?? 0,
      title: title || "Untitled Article",
      slug: slug || "untitled-article",
      subtitle: subtitle || null,
      excerpt: excerpt || null,
      contentJson,
      contentHtml,
      coverMediaId: coverMedia?.id ?? null,
      status,
      publishedAt: article?.publishedAt ?? new Date(),
      scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
      authorId: article?.authorId ?? user.id,
      primaryCategoryId: primaryCat?.id ?? null,
      isBreaking,
      isFeatured,
      videoUrl: videoUrl || null,
      viewCount: article?.viewCount ?? 0,
      readingTimeMin: Math.max(1, Math.ceil(wordCount / 200)),
      seoTitle: seoTitle || null,
      seoDescription: seoDescription || null,
      ogMediaId: article?.ogMediaId ?? null,
      externalId: article?.externalId ?? null,
      createdAt: article?.createdAt ?? new Date(),
      updatedAt: new Date(),
      author: article?.author ?? {
        id: user.id,
        name: user.name,
        slug: user.slug,
        bio: null,
      },
      primaryCategory: primaryCat,
      categories: matchedCats,
      tags: matchedTags,
      coverMedia,
    };
  }, [
    article,
    categories,
    tags,
    title,
    slug,
    subtitle,
    excerpt,
    contentJson,
    contentHtml,
    coverMedia,
    status,
    scheduledAt,
    primaryCategoryId,
    selectedCategoryIds,
    selectedTagIds,
    isBreaking,
    isFeatured,
    videoUrl,
    seoTitle,
    seoDescription,
    user,
  ]);

  function toggleCategory(id: number) {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleTag(id: number) {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 text-start">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/articles"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Articles</span>
          </Link>
          <div>
            <h1 className="text-sm font-semibold text-zinc-950 sm:text-base">
              {isNew ? "New Article" : title || "Edit Article"}
            </h1>
            {!isNew && article && (
              <div className="text-xs text-zinc-500">
                /article/{article.slug} · {article.status}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 1:1 Live Preview mode toggle */}
          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "edit"
                  ? "bg-white text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("split")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "split"
                  ? "bg-white text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Split 1:1</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("preview")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "preview"
                  ? "bg-white text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview</span>
            </button>
          </div>

          {!isNew && previewPath && (
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-zinc-200 bg-white">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}${previewPath}`,
                    );
                    setPreviewCopied(true);
                    setTimeout(() => setPreviewCopied(false), 2000);
                  } catch {
                    // Ignore clipboard permission errors.
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                {previewCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Share2 className="h-3.5 w-3.5" />
                )}
                <span>
                  {previewCopied ? "Copied Preview Link" : "Share Preview"}
                </span>
              </button>
              <a
                href={previewPath}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open signed preview link in new tab"
                className="border-s border-zinc-200 px-2 py-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {!isNew && (
            <button
              type="button"
              onClick={() => setRevisionsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
            >
              <History className="h-3.5 w-3.5" />
              <span>Revisions ({revisions.length})</span>
            </button>
          )}

          <button
            type="submit"
            form="article-editor-form"
            name="intent"
            value="save"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{isSaving ? "Saving..." : "Save Article"}</span>
          </button>
        </div>
      </div>

      {actionData?.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionData.error}
        </div>
      )}

      {savedBanner && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm text-teal-900"
        >
          Article saved and edge cache purged.
        </div>
      )}

      {restoredBanner && (
        <div
          role="status"
          className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900"
        >
          Revision restored and edge cache purged.
        </div>
      )}

      <div
        className={
          viewMode === "split" ? "grid gap-6 xl:grid-cols-2" : "space-y-6"
        }
      >
        {/* Editor Form */}
        {viewMode !== "preview" && (
          <Form
            id="article-editor-form"
            method="post"
            className={
              viewMode === "split"
                ? "space-y-5"
                : "grid gap-6 lg:grid-cols-12"
            }
          >
            <input type="hidden" name="contentJson" value={contentJson} />
            <input type="hidden" name="contentHtml" value={contentHtml} />
            <input
              type="hidden"
              name="coverMediaId"
              value={coverMedia ? String(coverMedia.id) : ""}
            />

            {/* Main Writing Column */}
            <div
              className={
                viewMode === "split" ? "space-y-4" : "space-y-4 lg:col-span-8"
              }
            >
              <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <div>
                  <label
                    htmlFor="article-title"
                    className="block text-xs font-semibold tracking-wide text-zinc-500 uppercase"
                  >
                    Headline
                  </label>
                  <input
                    id="article-title"
                    name="title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Enter compelling headline..."
                    className="mt-1.5 block w-full rounded-lg border border-zinc-300 px-3.5 py-2.5 font-serif text-xl font-bold text-zinc-950 focus:border-zinc-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="article-subtitle"
                    className="block text-xs font-medium text-zinc-600"
                  >
                    Subtitle / Standfirst
                  </label>
                  <input
                    id="article-subtitle"
                    name="subtitle"
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="Optional secondary deck..."
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="article-excerpt"
                    className="block text-xs font-medium text-zinc-600"
                  >
                    Excerpt (Cards &amp; RSS)
                  </label>
                  <textarea
                    id="article-excerpt"
                    name="excerpt"
                    rows={2}
                    value={excerpt}
                    onChange={(e) => setExcerpt(e.target.value)}
                    placeholder="Concise summary for homepage cards and feeds..."
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-950 focus:outline-none"
                  />
                </div>
              </div>

              <RichEditor
                initialJson={contentJson}
                initialHtml={contentHtml}
                mediaItems={mediaItems}
                onChange={({ json, html }) => {
                  setContentJson(json);
                  setContentHtml(html);
                }}
              />
            </div>

            {/* Publishing & SEO Sidebar */}
            <aside
              className={
                viewMode === "split" ? "space-y-4" : "space-y-4 lg:col-span-4"
              }
            >
              {/* Publishing Controls */}
              <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Publishing
                </h2>

                <div>
                  <label
                    htmlFor="article-status"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Status
                  </label>
                  <select
                    id="article-status"
                    name="status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm capitalize focus:border-zinc-950 focus:outline-none"
                  >
                    {articleStatuses.map((opt) => {
                      const restricted =
                        user.role === "author" &&
                        (opt === "published" || opt === "scheduled");
                      return (
                        <option key={opt} value={opt} disabled={restricted}>
                          {opt}
                          {restricted ? " (Editor/Admin only)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {status === "scheduled" && (
                  <div>
                    <label
                      htmlFor="article-scheduled-at"
                      className="block text-xs font-medium text-zinc-700"
                    >
                      Scheduled Publish Time
                    </label>
                    <input
                      id="article-scheduled-at"
                      name="scheduledAt"
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex flex-col gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-800">
                    <input
                      type="checkbox"
                      name="isBreaking"
                      checked={isBreaking}
                      onChange={(e) => setIsBreaking(e.target.checked)}
                    />
                    <span>Breaking News Ticker</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-zinc-800">
                    <input
                      type="checkbox"
                      name="isFeatured"
                      checked={isFeatured}
                      onChange={(e) => setIsFeatured(e.target.checked)}
                    />
                    <span>Featured Spotlight</span>
                  </label>
                </div>
              </section>

              <AiCopilotCard
                title={title}
                contentHtml={contentHtml}
                onApplyTitle={(next) => setTitle(next)}
                onApplyExcerpt={(next) => setExcerpt(next)}
              />

              {!isNew && article && (
                <LiveBlogPanel
                  articleId={article.id}
                  initialData={initialLiveBlog}
                />
              )}

              {/* Post Format & Header Layout */}
              <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Post Format &amp; Header Layout
                </h2>

                <div>
                  <label
                    htmlFor="article-post-format"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Post Type / Format
                  </label>
                  <select
                    id="article-post-format"
                    name="postFormat"
                    value={postFormat}
                    onChange={(e) => setPostFormat(e.target.value as PostFormat)}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
                  >
                    {POST_FORMATS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {POST_FORMAT_LABELS[fmt].en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="article-post-header"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Header Layout Style
                  </label>
                  <select
                    id="article-post-header"
                    name="postHeader"
                    value={postHeader}
                    onChange={(e) =>
                      setPostHeader(e.target.value as PostHeaderType)
                    }
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
                  >
                    {POST_HEADER_TYPES.map((hdr) => (
                      <option key={hdr} value={hdr}>
                        {POST_HEADER_LABELS[hdr].en}
                      </option>
                    ))}
                  </select>
                </div>

                {postFormat === "review-scorecard" && (
                  <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Review Score (0–10)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        name="reviewScore"
                        value={reviewScore}
                        onChange={(e) => setReviewScore(e.target.value)}
                        placeholder="8.5"
                        className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Pros (one per line)
                      </label>
                      <textarea
                        name="reviewPros"
                        rows={2}
                        value={reviewProsText}
                        onChange={(e) => setReviewProsText(e.target.value)}
                        placeholder="Fast edge rendering&#10;Zero cold starts"
                        className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700">
                        Cons (one per line)
                      </label>
                      <textarea
                        name="reviewCons"
                        rows={2}
                        value={reviewConsText}
                        onChange={(e) => setReviewConsText(e.target.value)}
                        placeholder="Requires Cloudflare account"
                        className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
              </section>

              {/* Cover Media & Video */}
              <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Cover Media &amp; Video
                </h2>

                {coverMedia ? (
                  <div className="space-y-2">
                    <img
                      src={coverMedia.url}
                      alt={coverMedia.altText || coverMedia.filename}
                      className="aspect-video w-full rounded-lg border border-zinc-200 object-cover"
                    />
                    <div className="flex items-center justify-between text-xs text-zinc-600">
                      <span className="truncate">{coverMedia.filename}</span>
                      <button
                        type="button"
                        onClick={() => setCoverMedia(null)}
                        className="font-medium text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCoverPickerOpen(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 py-6 text-xs font-medium text-zinc-600 transition hover:border-zinc-500 hover:text-zinc-950"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>Choose Cover Image from R2</span>
                  </button>
                )}

                {coverMedia && (
                  <button
                    type="button"
                    onClick={() => setCoverPickerOpen(true)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Change Cover Media
                  </button>
                )}

                <div>
                  <label
                    htmlFor="article-video-url"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Video URL (YouTube, Vimeo, or MP4)
                  </label>
                  <input
                    id="article-video-url"
                    name="videoUrl"
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-950 focus:outline-none"
                  />
                </div>
              </section>

              {/* Taxonomy */}
              <section className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Categories &amp; Tags
                </h2>

                <div>
                  <label
                    htmlFor="article-primary-cat"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Primary Category
                  </label>
                  <select
                    id="article-primary-cat"
                    name="primaryCategoryId"
                    value={primaryCategoryId}
                    onChange={(e) =>
                      setPrimaryCategoryId(
                        e.target.value ? Number(e.target.value) : "",
                      )
                    }
                    className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                  >
                    <option value="">None</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-zinc-700">
                    Additional Categories
                  </div>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-2.5">
                    {categories.map((cat) => (
                      <label
                        key={cat.id}
                        className="flex items-center gap-2 text-xs text-zinc-800"
                      >
                        <input
                          type="checkbox"
                          name="categoryIds"
                          value={cat.id}
                          checked={selectedCategoryIds.includes(cat.id)}
                          onChange={() => toggleCategory(cat.id)}
                        />
                        <span>{cat.name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-zinc-700">
                    Tags
                  </div>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-2.5">
                    {tags.map((tag) => (
                      <label
                        key={tag.id}
                        className="flex items-center gap-2 text-xs text-zinc-800"
                      >
                        <input
                          type="checkbox"
                          name="tagIds"
                          value={tag.id}
                          checked={selectedTagIds.includes(tag.id)}
                          onChange={() => toggleTag(tag.id)}
                        />
                        <span>#{tag.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </section>

              {/* SEO */}
              <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-zinc-950">
                  SEO &amp; Permalink
                </h2>

                <div>
                  <label
                    htmlFor="article-slug"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    URL Slug
                  </label>
                  <input
                    id="article-slug"
                    name="slug"
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="auto-generated-from-title"
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs focus:border-zinc-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="article-seo-title"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    SEO Title
                  </label>
                  <input
                    id="article-seo-title"
                    name="seoTitle"
                    type="text"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    placeholder={title || "Override search headline"}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-950 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="article-seo-desc"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Meta Description
                  </label>
                  <textarea
                    id="article-seo-desc"
                    name="seoDescription"
                    rows={2}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder={excerpt || "Search engine summary..."}
                    className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-xs focus:border-zinc-950 focus:outline-none"
                  />
                </div>

                <SeoScorecard
                  title={title}
                  subtitle={subtitle}
                  excerpt={excerpt}
                  seoTitle={seoTitle}
                  seoDescription={seoDescription}
                  contentHtml={contentHtml}
                  hasCoverOrVideo={Boolean(coverMedia || videoUrl.trim())}
                />

                <SeoPreviewCard
                  title={seoTitle || title}
                  description={seoDescription || excerpt}
                  slug={slug}
                  siteTitle={settings.siteInfo.title}
                />
              </section>

              {!isNew && (
                <section className="rounded-xl border border-red-200 bg-red-50/50 p-4">
                  <button
                    type="submit"
                    name="intent"
                    value="delete"
                    onClick={(e) => {
                      if (!confirm("Delete this article?")) e.preventDefault();
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Article</span>
                  </button>
                </section>
              )}
            </aside>
          </Form>
        )}

        {/* 1:1 Live Preview Pane */}
        {viewMode !== "edit" && (
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-[var(--cms-bg)] shadow-xs">
            <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-600">
              <span>1:1 Live Public Preview</span>
              <span>{settings.siteInfo.direction.toUpperCase()}</span>
            </div>
            <div className="max-h-[85vh] overflow-y-auto">
              <ArticleView
                article={livePreviewArticle}
                related={[]}
                settings={settings}
                displayMeta={{
                  postFormat,
                  postHeader,
                  reviewScore: reviewScore ? Number.parseFloat(reviewScore) : null,
                  reviewPros: reviewProsText
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  reviewCons: reviewConsText
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                }}
                isPreview={true}
              />
            </div>
          </div>
        )}
      </div>

      {/* Revision History Drawer */}
      {revisionsOpen && !isNew && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-label="Revision History"
        >
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
              <h2 className="text-base font-semibold text-zinc-950">
                Revision History
              </h2>
              <button
                type="button"
                onClick={() => {
                  setRevisionsOpen(false);
                  setCompareRevId(null);
                }}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100"
                aria-label="Close revisions"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {revisions.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  No prior revisions yet. Revisions are recorded automatically
                  when an article is updated.
                </p>
              ) : (
                revisions.map((rev) => {
                  const isComparing = compareRevId === rev.id;
                  const diffEntries = isComparing
                    ? diffParagraphLists(
                        extractParagraphsFromTipTapJson(rev.contentJson),
                        extractParagraphsFromTipTapJson(contentJson),
                      )
                    : [];
                  const headlineChanged = isComparing && rev.title !== title;

                  return (
                    <div
                      key={rev.id}
                      className="rounded-lg border border-zinc-200 p-3.5 text-start"
                    >
                      <div className="text-sm font-semibold text-zinc-950">
                        {rev.title}
                      </div>
                      <div
                        suppressHydrationWarning
                        className="mt-1 text-xs text-zinc-500"
                      >
                        Saved by {rev.savedByName || "Editor"} ·{" "}
                        {new Date(rev.createdAt).toLocaleString()}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Form method="post">
                          <input
                            type="hidden"
                            name="intent"
                            value="restore_revision"
                          />
                          <input
                            type="hidden"
                            name="revisionId"
                            value={rev.id}
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Restore This Version</span>
                          </button>
                        </Form>

                        <button
                          type="button"
                          onClick={() =>
                            setCompareRevId(isComparing ? null : rev.id)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                            isComparing
                              ? "border-blue-300 bg-blue-50 text-blue-700"
                              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                          }`}
                        >
                          <GitCompare className="h-3 w-3" />
                          <span>
                            {isComparing ? "Hide Diff" : "Compare Diff"}
                          </span>
                        </button>
                      </div>

                      {isComparing && (
                        <div className="mt-3 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs">
                          <div className="font-semibold text-zinc-700">
                            Changes from this revision → current draft
                          </div>

                          {headlineChanged && (
                            <div className="space-y-1">
                              <div className="rounded bg-rose-50 px-2 py-1 text-rose-800 line-through">
                                - {rev.title}
                              </div>
                              <div className="rounded bg-emerald-50 px-2 py-1 text-emerald-800">
                                + {title}
                              </div>
                            </div>
                          )}

                          {diffEntries.filter((d) => d.kind !== "same").length ===
                            0 && !headlineChanged ? (
                            <p className="text-zinc-500">
                              No text differences between this revision and the
                              current draft.
                            </p>
                          ) : (
                            <div className="max-h-60 space-y-1 overflow-y-auto">
                              {diffEntries.map((entry, idx) => (
                                <div
                                  key={idx}
                                  className={
                                    entry.kind === "added"
                                      ? "rounded bg-emerald-50 px-2 py-1 text-emerald-900"
                                      : entry.kind === "removed"
                                        ? "rounded bg-rose-50 px-2 py-1 text-rose-900 line-through"
                                        : "px-2 py-0.5 text-zinc-500"
                                  }
                                >
                                  {entry.kind === "added"
                                    ? `+ ${entry.text}`
                                    : entry.kind === "removed"
                                      ? `- ${entry.text}`
                                      : entry.text}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        isOpen={coverPickerOpen}
        onClose={() => setCoverPickerOpen(false)}
        onSelect={(media) => setCoverMedia(media)}
        initialMedia={mediaItems}
        title="Select Cover Image"
      />
    </div>
  );
}
