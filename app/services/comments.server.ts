import { and, asc, desc, eq } from "drizzle-orm";
import type { Database } from "~/db/client";
import { articles, comments, type CommentStatus } from "~/db/schema";

export interface PublicCommentItem {
  id: number;
  articleId: number;
  parentId: number | null;
  authorName: string;
  isStaff: boolean;
  content: string;
  likesCount: number;
  createdAt: string;
  replies: PublicCommentItem[];
}

export interface AdminCommentItem {
  id: number;
  articleId: number;
  articleTitle: string;
  articleSlug: string;
  parentId: number | null;
  authorName: string;
  authorEmail: string;
  isStaff: boolean;
  content: string;
  status: CommentStatus;
  createdAt: Date;
}

const CREATE_COMMENTS_SQL = `
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'approved',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS comments_article_id_idx ON comments(article_id);
CREATE INDEX IF NOT EXISTS comments_parent_id_idx ON comments(parent_id);
CREATE INDEX IF NOT EXISTS comments_status_idx ON comments(status);
`;

export async function ensureCommentsTable(d1: D1Database): Promise<void> {
  const statements = CREATE_COMMENTS_SQL.split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  await d1.batch(statements.map((stmt) => d1.prepare(stmt)));
  try {
    await d1
      .prepare(
        "ALTER TABLE comments ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0",
      )
      .run();
  } catch {
    // Column already exists on current schemas.
  }
}

export function buildCommentTree(
  rows: Array<{
    id: number;
    articleId: number;
    parentId: number | null;
    authorName: string;
    userId: number | null;
    content: string;
    likesCount?: number;
    createdAt: Date;
  }>,
): PublicCommentItem[] {
  const byId = new Map<number, PublicCommentItem>();
  const roots: PublicCommentItem[] = [];

  for (const row of rows) {
    byId.set(row.id, {
      id: row.id,
      articleId: row.articleId,
      parentId: row.parentId,
      authorName: row.authorName,
      isStaff: row.userId !== null,
      content: row.content,
      likesCount: Math.max(0, Number(row.likesCount ?? 0) || 0),
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : new Date(row.createdAt).toISOString(),
      replies: [],
    });
  }

  for (const item of byId.values()) {
    if (item.parentId !== null) {
      const parent = byId.get(item.parentId);
      if (parent) {
        parent.replies.push(item);
        continue;
      }
    }
    roots.push(item);
  }

  return roots;
}

export async function listArticleComments(
  db: Database,
  d1: D1Database,
  articleId: number,
): Promise<{ total: number; tree: PublicCommentItem[] }> {
  const queryRows = async () =>
    db
      .select({
        id: comments.id,
        articleId: comments.articleId,
        parentId: comments.parentId,
        authorName: comments.authorName,
        userId: comments.userId,
        content: comments.content,
        likesCount: comments.likesCount,
        createdAt: comments.createdAt,
      })
      .from(comments)
      .where(
        and(eq(comments.articleId, articleId), eq(comments.status, "approved")),
      )
      .orderBy(asc(comments.createdAt), asc(comments.id));

  try {
    const rows = await queryRows();
    return {
      total: rows.length,
      tree: buildCommentTree(rows),
    };
  } catch {
    await ensureCommentsTable(d1);
    try {
      const rows = await queryRows();
      return {
        total: rows.length,
        tree: buildCommentTree(rows),
      };
    } catch {
      return { total: 0, tree: [] };
    }
  }
}

export async function createComment(
  db: Database,
  d1: D1Database,
  input: {
    articleId: number;
    parentId?: number | null;
    authorName: string;
    authorEmail: string;
    userId?: number | null;
    content: string;
    status?: CommentStatus;
  },
): Promise<{ ok: true; comment: PublicCommentItem } | { ok: false; error: string; status: number }> {
  await ensureCommentsTable(d1);

  const authorName = input.authorName.trim();
  const authorEmail = input.authorEmail.trim().toLowerCase();
  const content = input.content.trim();

  if (!authorName || authorName.length > 80) {
    return { ok: false, error: "Please enter your name (1-80 characters).", status: 400 };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authorEmail)) {
    return { ok: false, error: "Please enter a valid email address.", status: 400 };
  }
  if (!content || content.length > 2000) {
    return { ok: false, error: "Comment must be between 1 and 2000 characters.", status: 400 };
  }

  const [article] = await db
    .select({ id: articles.id, status: articles.status })
    .from(articles)
    .where(eq(articles.id, input.articleId))
    .limit(1);

  if (!article || article.status !== "published") {
    return { ok: false, error: "Article not found.", status: 404 };
  }

  let resolvedParentId: number | null = null;
  if (input.parentId !== undefined && input.parentId !== null) {
    const [parent] = await db
      .select({ id: comments.id, articleId: comments.articleId })
      .from(comments)
      .where(eq(comments.id, input.parentId))
      .limit(1);

    if (!parent || parent.articleId !== input.articleId) {
      return { ok: false, error: "Parent comment not found for this article.", status: 400 };
    }
    resolvedParentId = parent.id;
  }

  const [inserted] = await db
    .insert(comments)
    .values({
      articleId: input.articleId,
      parentId: resolvedParentId,
      authorName,
      authorEmail,
      userId: input.userId ?? null,
      content,
      status: input.status ?? "approved",
    })
    .returning();

  return {
    ok: true,
    comment: {
      id: inserted.id,
      articleId: inserted.articleId,
      parentId: inserted.parentId,
      authorName: inserted.authorName,
      isStaff: inserted.userId !== null,
      content: inserted.content,
      likesCount: inserted.likesCount ?? 0,
      createdAt:
        inserted.createdAt instanceof Date
          ? inserted.createdAt.toISOString()
          : new Date(inserted.createdAt).toISOString(),
      replies: [],
    },
  };
}

export async function listAllCommentsForAdmin(
  db: Database,
  d1: D1Database,
  statusFilter?: CommentStatus,
): Promise<AdminCommentItem[]> {
  await ensureCommentsTable(d1);

  const query = db
    .select({
      id: comments.id,
      articleId: comments.articleId,
      articleTitle: articles.title,
      articleSlug: articles.slug,
      parentId: comments.parentId,
      authorName: comments.authorName,
      authorEmail: comments.authorEmail,
      userId: comments.userId,
      content: comments.content,
      status: comments.status,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .innerJoin(articles, eq(comments.articleId, articles.id));

  const rows = statusFilter
    ? await query
        .where(eq(comments.status, statusFilter))
        .orderBy(desc(comments.createdAt), desc(comments.id))
    : await query.orderBy(desc(comments.createdAt), desc(comments.id));

  return rows.map((row) => ({
    id: row.id,
    articleId: row.articleId,
    articleTitle: row.articleTitle,
    articleSlug: row.articleSlug,
    parentId: row.parentId,
    authorName: row.authorName,
    authorEmail: row.authorEmail,
    isStaff: row.userId !== null,
    content: row.content,
    status: row.status,
    createdAt: row.createdAt,
  }));
}

export async function updateCommentStatus(
  db: Database,
  d1: D1Database,
  id: number,
  status: CommentStatus,
): Promise<void> {
  await ensureCommentsTable(d1);
  await db.update(comments).set({ status }).where(eq(comments.id, id));
}

export async function upvoteComment(
  db: Database,
  d1: D1Database,
  commentId: number,
  delta: 1 | -1,
): Promise<
  | { ok: true; id: number; likesCount: number }
  | { ok: false; error: string; status: number }
> {
  await ensureCommentsTable(d1);

  const [existing] = await db
    .select({ id: comments.id, likesCount: comments.likesCount })
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.status, "approved")))
    .limit(1);

  if (!existing) {
    return { ok: false, error: "Comment not found.", status: 404 };
  }

  const nextLikes = Math.max(0, (existing.likesCount ?? 0) + delta);
  await db
    .update(comments)
    .set({ likesCount: nextLikes })
    .where(eq(comments.id, commentId));

  return { ok: true, id: commentId, likesCount: nextLikes };
}

export async function deleteComment(
  db: Database,
  d1: D1Database,
  id: number,
): Promise<void> {
  await ensureCommentsTable(d1);
  await db.delete(comments).where(eq(comments.id, id));
}
