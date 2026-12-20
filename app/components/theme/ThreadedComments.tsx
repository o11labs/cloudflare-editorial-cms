import { MessageSquare, Reply, ShieldCheck, ThumbsUp } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { PublicCommentItem } from "~/services/comments.server";

const LIKED_COMMENTS_KEY = "cms_liked_comments";

interface ThreadedCommentsProps {
  articleId: number;
  initialTree: PublicCommentItem[];
  initialTotal: number;
  locale: string;
}

function formatCommentDate(iso: string, locale: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(locale.startsWith("ar") ? "ar-EG" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(parsed);
}

function insertReplyIntoTree(
  nodes: PublicCommentItem[],
  reply: PublicCommentItem,
): PublicCommentItem[] {
  if (reply.parentId === null) {
    return [...nodes, reply];
  }
  return nodes.map((node) => {
    if (node.id === reply.parentId) {
      return { ...node, replies: [...node.replies, reply] };
    }
    if (node.replies.length > 0) {
      return { ...node, replies: insertReplyIntoTree(node.replies, reply) };
    }
    return node;
  });
}

function updateLikesInTree(
  nodes: PublicCommentItem[],
  commentId: number,
  likesCount: number,
): PublicCommentItem[] {
  return nodes.map((node) => {
    if (node.id === commentId) {
      return { ...node, likesCount };
    }
    if (node.replies.length > 0) {
      return {
        ...node,
        replies: updateLikesInTree(node.replies, commentId, likesCount),
      };
    }
    return node;
  });
}

function CommentForm({
  articleId,
  parentId = null,
  locale,
  onSuccess,
  onCancel,
}: {
  articleId: number;
  parentId?: number | null;
  locale: string;
  onSuccess: (comment: PublicCommentItem, pendingModeration?: boolean) => void;
  onCancel?: () => void;
}) {
  const isArabic = locale.startsWith("ar");
  const [authorName, setAuthorName] = useState("");
  const [authorEmail, setAuthorEmail] = useState("");
  const [content, setContent] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setPendingNotice(null);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articleId,
          parentId,
          authorName,
          authorEmail,
          content,
          website,
        }),
      });
      const payload = (await res.json()) as {
        comment?: PublicCommentItem;
        pendingModeration?: boolean;
        error?: string;
      };
      if (!res.ok || !payload.comment) {
        setError(
          payload.error ??
            (isArabic ? "تعذر نشر التعليق." : "Could not post comment."),
        );
      } else {
        setContent("");
        if (payload.pendingModeration) {
          setPendingNotice(
            isArabic
              ? "تم استلام تعليقك وهو بانتظار موافقة هيئة التحرير."
              : "Your comment has been submitted and is awaiting editorial approval.",
          );
        } else {
          onSuccess(payload.comment, false);
        }
      }
    } catch {
      setError(isArabic ? "حدث خطأ في الاتصال." : "Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-2xl border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 p-4 sm:p-5"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--cms-text-muted)]">
            {isArabic ? "الاسم *" : "Name *"}
          </label>
          <input
            type="text"
            required
            maxLength={80}
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value)}
            placeholder={isArabic ? "اسمك الكامل" : "Your name"}
            className="w-full rounded-xl border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3.5 py-2.5 text-sm text-[var(--cms-text)] focus:border-[var(--cms-primary)] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[var(--cms-text-muted)]">
            {isArabic ? "البريد الإلكتروني * (لن يُنشر)" : "Email * (kept private)"}
          </label>
          <input
            type="email"
            required
            value={authorEmail}
            onChange={(e) => setAuthorEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3.5 py-2.5 text-sm text-[var(--cms-text)] focus:border-[var(--cms-primary)] focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-semibold text-[var(--cms-text-muted)]">
          {parentId
            ? isArabic
              ? "الرد *"
              : "Your reply *"
            : isArabic
              ? "التعليق *"
              : "Comment *"}
        </label>
        <textarea
          required
          rows={parentId ? 3 : 4}
          maxLength={2000}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={
            isArabic
              ? "شاركنا رأيك بأسلوب بنّاء..."
              : "Join the editorial discussion..."
          }
          className="w-full rounded-xl border border-[var(--cms-border)] bg-[var(--cms-surface)] px-3.5 py-2.5 text-sm text-[var(--cms-text)] focus:border-[var(--cms-primary)] focus:outline-none"
        />
      </div>

      {/* Honeypot anti-spam field */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </label>
      </div>

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
      {pendingNotice && (
        <p className="text-xs font-medium text-emerald-700">{pendingNotice}</p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-full bg-[var(--cms-primary)] px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 disabled:opacity-50"
        >
          {submitting
            ? isArabic
              ? "جاري النشر..."
              : "Posting..."
            : parentId
              ? isArabic
                ? "إرسال الرد"
                : "Post Reply"
              : isArabic
                ? "نشر التعليق"
                : "Post Comment"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface)] px-4 py-2 text-xs font-semibold text-[var(--cms-text-muted)] transition hover:text-[var(--cms-text)]"
          >
            {isArabic ? "إلغاء" : "Cancel"}
          </button>
        )}
      </div>
    </form>
  );
}

function CommentNode({
  comment,
  articleId,
  locale,
  depth = 0,
  likedIds,
  onToggleLike,
  onReplyAdded,
}: {
  comment: PublicCommentItem;
  articleId: number;
  locale: string;
  depth?: number;
  likedIds: number[];
  onToggleLike: (comment: PublicCommentItem) => void;
  onReplyAdded: (reply: PublicCommentItem) => void;
}) {
  const [replyOpen, setReplyOpen] = useState(false);
  const isArabic = locale.startsWith("ar");
  const initial = comment.authorName.trim().slice(0, 1).toUpperCase() || "?";
  const isLiked = likedIds.includes(comment.id);
  const likesCount = Math.max(0, comment.likesCount ?? 0);

  return (
    <div
      className={
        depth > 0
          ? "mt-4 border-s-2 border-[var(--cms-border)] ps-4 sm:ps-5"
          : "border-b border-[var(--cms-border)] py-5 last:border-b-0"
      }
    >
      <div className="flex items-start gap-3">
        <div
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--cms-primary)]/10 font-display text-xs font-bold text-[var(--cms-primary)]"
        >
          {initial}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-display font-bold text-[var(--cms-text)] capitalize">
              {comment.authorName}
            </span>
            {comment.isStaff && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cms-primary)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--cms-primary)]">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {isArabic ? "فريق التحرير" : "Editorial Staff"}
              </span>
            )}
            <span className="text-[var(--cms-border)]">·</span>
            <time
              suppressHydrationWarning
              className="text-[var(--cms-text-muted)]"
            >
              {formatCommentDate(comment.createdAt, locale)}
            </time>
          </div>

          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[var(--cms-text)]">
            {comment.content}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleLike(comment)}
              aria-pressed={isLiked}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                isLiked
                  ? "border-[var(--cms-primary)] bg-[var(--cms-primary)]/10 text-[var(--cms-primary)]"
                  : "border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 text-[var(--cms-text-muted)] hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
              }`}
            >
              <ThumbsUp
                className={`h-3 w-3 ${isLiked ? "fill-current" : ""}`}
                aria-hidden="true"
              />
              <span>{likesCount}</span>
            </button>

            {depth < 4 && (
              <button
                type="button"
                onClick={() => setReplyOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/60 px-3 py-1 text-xs font-semibold text-[var(--cms-text-muted)] transition hover:border-[var(--cms-primary)]/40 hover:text-[var(--cms-primary)]"
              >
                <Reply className="h-3 w-3" aria-hidden="true" />
                <span>{isArabic ? "رد" : "Reply"}</span>
              </button>
            )}
          </div>

          {replyOpen && (
            <div className="mt-3">
              <CommentForm
                articleId={articleId}
                parentId={comment.id}
                locale={locale}
                onSuccess={(reply) => {
                  setReplyOpen(false);
                  onReplyAdded(reply);
                }}
                onCancel={() => setReplyOpen(false)}
              />
            </div>
          )}

          {comment.replies.length > 0 && (
            <div className="mt-2">
              {comment.replies.map((child) => (
                <CommentNode
                  key={child.id}
                  comment={child}
                  articleId={articleId}
                  locale={locale}
                  depth={depth + 1}
                  likedIds={likedIds}
                  onToggleLike={onToggleLike}
                  onReplyAdded={onReplyAdded}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ThreadedComments({
  articleId,
  initialTree,
  initialTotal,
  locale,
}: ThreadedCommentsProps) {
  const [tree, setTree] = useState<PublicCommentItem[]>(initialTree);
  const [total, setTotal] = useState(initialTotal);
  const [sortMode, setSortMode] = useState<"top" | "newest">("top");
  const [likedIds, setLikedIds] = useState<number[]>([]);
  const isArabic = locale.startsWith("ar");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LIKED_COMMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setLikedIds(parsed.filter((v): v is number => typeof v === "number"));
        }
      }
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const sortedTree = useMemo(() => {
    const items = [...tree];
    items.sort((a, b) => {
      if (sortMode === "top") {
        const likesDiff = (b.likesCount ?? 0) - (a.likesCount ?? 0);
        if (likesDiff !== 0) return likesDiff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return items;
  }, [tree, sortMode]);

  function handleNewComment(comment: PublicCommentItem) {
    setTree((prev) => insertReplyIntoTree(prev, comment));
    setTotal((t) => t + 1);
  }

  async function handleToggleLike(comment: PublicCommentItem) {
    const alreadyLiked = likedIds.includes(comment.id);
    const delta: 1 | -1 = alreadyLiked ? -1 : 1;
    const nextLiked = alreadyLiked
      ? likedIds.filter((id) => id !== comment.id)
      : [...likedIds, comment.id];
    const optimisticLikes = Math.max(0, (comment.likesCount ?? 0) + delta);

    setLikedIds(nextLiked);
    setTree((prev) => updateLikesInTree(prev, comment.id, optimisticLikes));

    try {
      window.localStorage.setItem(LIKED_COMMENTS_KEY, JSON.stringify(nextLiked));
    } catch {
      // Ignore storage access errors.
    }

    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: "upvote",
          commentId: comment.id,
          delta,
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { likesCount?: number };
        if (typeof payload.likesCount === "number") {
          setTree((prev) =>
            updateLikesInTree(prev, comment.id, payload.likesCount!),
          );
        }
      }
    } catch {
      // Keep optimistic count on transient error.
    }
  }

  return (
    <section
      id="comments"
      className="mt-8 rounded-3xl border border-[var(--cms-border)] bg-[var(--cms-surface)] p-6 shadow-xs sm:p-10"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="h-6 w-1.5 shrink-0 rounded-full bg-[var(--cms-primary)]"
          />
          <h2 className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-[-0.02em] text-[var(--cms-text)] sm:text-2xl">
            <MessageSquare className="h-5 w-5 text-[var(--cms-primary)]" aria-hidden="true" />
            <span>{isArabic ? "التعليقات" : "Discussion"}</span>
          </h2>
          <span className="rounded-full bg-[var(--cms-surface-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--cms-text-muted)] tabular-nums">
            {total}
          </span>
        </div>

        {tree.length > 1 && (
          <div
            role="group"
            aria-label={isArabic ? "ترتيب التعليقات" : "Sort comments"}
            className="inline-flex rounded-full border border-[var(--cms-border)] bg-[var(--cms-surface-muted)]/70 p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              onClick={() => setSortMode("top")}
              className={`rounded-full px-3 py-1 transition ${
                sortMode === "top"
                  ? "bg-[var(--cms-surface)] text-[var(--cms-text)] shadow-xs"
                  : "text-[var(--cms-text-muted)] hover:text-[var(--cms-text)]"
              }`}
            >
              {isArabic ? "الأبرز" : "Top"}
            </button>
            <button
              type="button"
              onClick={() => setSortMode("newest")}
              className={`rounded-full px-3 py-1 transition ${
                sortMode === "newest"
                  ? "bg-[var(--cms-surface)] text-[var(--cms-text)] shadow-xs"
                  : "text-[var(--cms-text-muted)] hover:text-[var(--cms-text)]"
              }`}
            >
              {isArabic ? "الأحدث" : "Newest"}
            </button>
          </div>
        )}
      </div>

      <CommentForm
        articleId={articleId}
        locale={locale}
        onSuccess={handleNewComment}
      />

      <div className="mt-6">
        {sortedTree.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--cms-text-muted)]">
            {isArabic
              ? "لا توجد تعليقات بعد. كن أول من يشارك برأيه."
              : "No comments yet. Start the conversation above."}
          </p>
        ) : (
          sortedTree.map((comment) => (
            <CommentNode
              key={comment.id}
              comment={comment}
              articleId={articleId}
              locale={locale}
              likedIds={likedIds}
              onToggleLike={handleToggleLike}
              onReplyAdded={handleNewComment}
            />
          ))
        )}
      </div>
    </section>
  );
}
