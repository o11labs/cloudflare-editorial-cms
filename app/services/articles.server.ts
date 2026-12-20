import { and, desc, eq, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import type { Database } from "~/db/client";
import {
  articleCategories,
  articleRevisions,
  articles,
  articleTags,
  categories,
  media,
  tags,
  users,
  type Article,
  type ArticleRevision,
  type ArticleStatus,
  type Category,
  type Media,
  type Tag,
} from "~/db/schema";
import {
  calculateReadingTime,
  extractPlainText,
  sanitizeArticleHtml,
} from "~/lib/sanitize.server";
import { generateUniqueSlug } from "~/lib/slug";

export interface ArticleUpsertInput {
  title: string;
  slug?: string;
  subtitle?: string | null;
  excerpt?: string | null;
  contentJson: string;
  contentHtml: string;
  coverMediaId?: number | null;
  status?: ArticleStatus;
  publishedAt?: Date | null;
  scheduledAt?: Date | null;
  primaryCategoryId?: number | null;
  categoryIds?: number[];
  tagIds?: number[];
  isBreaking?: boolean;
  isFeatured?: boolean;
  videoUrl?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogMediaId?: number | null;
  externalId?: string | null;
  authorId?: number;
}

export interface ArticleSummary {
  id: number;
  title: string;
  slug: string;
  subtitle: string | null;
  excerpt: string | null;
  coverMediaId: number | null;
  status: ArticleStatus;
  publishedAt: Date | null;
  scheduledAt: Date | null;
  authorId: number;
  primaryCategoryId: number | null;
  isBreaking: boolean;
  isFeatured: boolean;
  videoUrl: string | null;
  viewCount: number;
  readingTimeMin: number;
  createdAt: Date;
  updatedAt: Date;
  author: { id: number; name: string; slug: string } | null;
  primaryCategory: {
    id: number;
    name: string;
    slug: string;
    color: string | null;
  } | null;
  coverMedia: Media | null;
}

export interface ArticleDetail extends Article {
  author: {
    id: number;
    name: string;
    slug: string;
    bio: string | null;
  } | null;
  primaryCategory: Category | null;
  categories: Category[];
  tags: Tag[];
  coverMedia: Media | null;
}

export interface ArticleListFilters {
  status?: ArticleStatus;
  categorySlug?: string;
  tagSlug?: string;
  authorId?: number;
  isBreaking?: boolean;
  isFeatured?: boolean;
  hasVideo?: boolean;
  limit?: number;
  offset?: number;
}

export interface ArticleRevisionWithAuthor extends ArticleRevision {
  savedByName: string | null;
}

interface TipTapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type?: string; attrs?: Record<string, unknown> }>;
  content?: TipTapNode[];
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderTipTapNode(node: TipTapNode): string {
  if (node.type === "text") {
    let text = escapeHtml(node.text ?? "");
    for (const mark of node.marks ?? []) {
      if (mark.type === "bold") text = `<strong>${text}</strong>`;
      else if (mark.type === "italic") text = `<em>${text}</em>`;
      else if (mark.type === "code") text = `<code>${text}</code>`;
      else if (mark.type === "link" && typeof mark.attrs?.href === "string") {
        text = `<a href="${escapeHtml(mark.attrs.href)}">${text}</a>`;
      }
    }
    return text;
  }

  const children = (node.content ?? []).map(renderTipTapNode).join("");

  switch (node.type) {
    case "doc":
      return children;
    case "paragraph":
      return `<p>${children}</p>`;
    case "heading": {
      const level = Number(node.attrs?.level ?? 2);
      const safeLevel = level >= 1 && level <= 6 ? level : 2;
      return `<h${safeLevel}>${children}</h${safeLevel}>`;
    }
    case "blockquote":
      return `<blockquote>${children}</blockquote>`;
    case "bulletList":
      return `<ul>${children}</ul>`;
    case "orderedList":
      return `<ol>${children}</ol>`;
    case "listItem":
      return `<li>${children}</li>`;
    case "codeBlock":
      return `<pre><code>${children}</code></pre>`;
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    case "image": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
      return src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">` : "";
    }
    case "video": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const title = typeof node.attrs?.title === "string" ? node.attrs.title : "";
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return src ? `<video controls src="${escapeHtml(src)}"${titleAttr}></video>` : "";
    }
    case "embed": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const title = typeof node.attrs?.title === "string" ? node.attrs.title : "Embedded media";
      return src ? `<iframe src="${escapeHtml(src)}" title="${escapeHtml(title)}"></iframe>` : "";
    }
    default:
      return children;
  }
}

function renderTipTapJsonToHtml(contentJson: string): string {
  try {
    const parsed = JSON.parse(contentJson) as TipTapNode;
    return sanitizeArticleHtml(renderTipTapNode(parsed));
  } catch {
    return "";
  }
}

export async function syncArticleFts(
  d1: D1Database,
  article: Pick<Article, "id" | "title" | "excerpt" | "contentHtml" | "status">,
): Promise<void> {
  await d1
    .prepare("DELETE FROM articles_fts WHERE article_id = ?")
    .bind(article.id)
    .run();

  if (article.status === "published") {
    const plainText = extractPlainText(article.contentHtml);
    await d1
      .prepare(
        "INSERT INTO articles_fts (article_id, title, excerpt, plain_text) VALUES (?, ?, ?, ?)",
      )
      .bind(article.id, article.title, article.excerpt ?? "", plainText)
      .run();
  }
}

async function syncArticleRelations(
  db: Database,
  articleId: number,
  primaryCategoryId: number | null | undefined,
  categoryIds?: number[],
  tagIds?: number[],
): Promise<void> {
  if (categoryIds !== undefined || primaryCategoryId !== undefined) {
    const mergedCategories = new Set<number>(categoryIds ?? []);
    if (primaryCategoryId) {
      mergedCategories.add(primaryCategoryId);
    }

    if (categoryIds !== undefined) {
      await db
        .delete(articleCategories)
        .where(eq(articleCategories.articleId, articleId));
    }

    if (mergedCategories.size > 0) {
      await db
        .insert(articleCategories)
        .values(
          Array.from(mergedCategories).map((categoryId) => ({
            articleId,
            categoryId,
          })),
        )
        .onConflictDoNothing();
    }
  }

  if (tagIds !== undefined) {
    await db.delete(articleTags).where(eq(articleTags.articleId, articleId));
    if (tagIds.length > 0) {
      const uniqueTagIds = Array.from(new Set(tagIds));
      await db
        .insert(articleTags)
        .values(uniqueTagIds.map((tagId) => ({ articleId, tagId })))
        .onConflictDoNothing();
    }
  }
}

async function hydrateArticleDetails(
  db: Database,
  rows: Article[],
): Promise<ArticleDetail[]> {
  if (rows.length === 0) return [];

  const articleIds = rows.map((r) => r.id);
  const authorIds = Array.from(new Set(rows.map((r) => r.authorId)));
  const mediaIds = Array.from(
    new Set(
      rows
        .map((r) => r.coverMediaId)
        .filter((id): id is number => id !== null && id !== undefined),
    ),
  );

  const [authorRows, mediaRows, catLinkRows, tagLinkRows] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        slug: users.slug,
        bio: users.bio,
      })
      .from(users)
      .where(inArray(users.id, authorIds)),
    mediaIds.length > 0
      ? db.select().from(media).where(inArray(media.id, mediaIds))
      : Promise.resolve([]),
    db
      .select({
        articleId: articleCategories.articleId,
        category: categories,
      })
      .from(articleCategories)
      .innerJoin(categories, eq(articleCategories.categoryId, categories.id))
      .where(inArray(articleCategories.articleId, articleIds)),
    db
      .select({
        articleId: articleTags.articleId,
        tag: tags,
      })
      .from(articleTags)
      .innerJoin(tags, eq(articleTags.tagId, tags.id))
      .where(inArray(articleTags.articleId, articleIds)),
  ]);

  const primaryCategoryIds = Array.from(
    new Set(
      rows
        .map((r) => r.primaryCategoryId)
        .filter((id): id is number => id !== null && id !== undefined),
    ),
  );
  const primaryCatRows =
    primaryCategoryIds.length > 0
      ? await db
          .select()
          .from(categories)
          .where(inArray(categories.id, primaryCategoryIds))
      : [];

  const authorMap = new Map(authorRows.map((a) => [a.id, a]));
  const mediaMap = new Map(mediaRows.map((m) => [m.id, m]));
  const primaryCatMap = new Map(primaryCatRows.map((c) => [c.id, c]));

  const catsByArticle = new Map<number, Category[]>();
  for (const link of catLinkRows) {
    const list = catsByArticle.get(link.articleId) ?? [];
    list.push(link.category);
    catsByArticle.set(link.articleId, list);
  }

  const tagsByArticle = new Map<number, Tag[]>();
  for (const link of tagLinkRows) {
    const list = tagsByArticle.get(link.articleId) ?? [];
    list.push(link.tag);
    tagsByArticle.set(link.articleId, list);
  }

  return rows.map((row) => ({
    ...row,
    author: authorMap.get(row.authorId) ?? null,
    primaryCategory: row.primaryCategoryId
      ? (primaryCatMap.get(row.primaryCategoryId) ?? null)
      : null,
    categories: catsByArticle.get(row.id) ?? [],
    tags: tagsByArticle.get(row.id) ?? [],
    coverMedia: row.coverMediaId
      ? (mediaMap.get(row.coverMediaId) ?? null)
      : null,
  }));
}

async function hydrateArticleSummaries(
  db: Database,
  rows: Article[],
): Promise<ArticleSummary[]> {
  if (rows.length === 0) return [];

  const authorIds = Array.from(new Set(rows.map((r) => r.authorId)));
  const primaryCatIds = Array.from(
    new Set(
      rows
        .map((r) => r.primaryCategoryId)
        .filter((id): id is number => id !== null && id !== undefined),
    ),
  );
  const mediaIds = Array.from(
    new Set(
      rows
        .map((r) => r.coverMediaId)
        .filter((id): id is number => id !== null && id !== undefined),
    ),
  );

  const [authorRows, catRows, mediaRows] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, slug: users.slug })
      .from(users)
      .where(inArray(users.id, authorIds)),
    primaryCatIds.length > 0
      ? db
          .select({
            id: categories.id,
            name: categories.name,
            slug: categories.slug,
            color: categories.color,
          })
          .from(categories)
          .where(inArray(categories.id, primaryCatIds))
      : Promise.resolve([]),
    mediaIds.length > 0
      ? db.select().from(media).where(inArray(media.id, mediaIds))
      : Promise.resolve([]),
  ]);

  const authorMap = new Map(authorRows.map((a) => [a.id, a]));
  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const mediaMap = new Map(mediaRows.map((m) => [m.id, m]));

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    subtitle: row.subtitle,
    excerpt: row.excerpt,
    coverMediaId: row.coverMediaId,
    status: row.status,
    publishedAt: row.publishedAt,
    scheduledAt: row.scheduledAt,
    authorId: row.authorId,
    primaryCategoryId: row.primaryCategoryId,
    isBreaking: row.isBreaking,
    isFeatured: row.isFeatured,
    videoUrl: row.videoUrl,
    viewCount: row.viewCount,
    readingTimeMin: row.readingTimeMin,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: authorMap.get(row.authorId) ?? null,
    primaryCategory: row.primaryCategoryId
      ? (catMap.get(row.primaryCategoryId) ?? null)
      : null,
    coverMedia: row.coverMediaId
      ? (mediaMap.get(row.coverMediaId) ?? null)
      : null,
  }));
}

export async function getArticleById(
  db: Database,
  id: number,
): Promise<ArticleDetail | null> {
  const [row] = await db.select().from(articles).where(eq(articles.id, id)).limit(1);
  if (!row) return null;
  const [detail] = await hydrateArticleDetails(db, [row]);
  return detail ?? null;
}

export async function getArticleBySlug(
  db: Database,
  slug: string,
  includeDrafts = false,
): Promise<ArticleDetail | null> {
  const condition = includeDrafts
    ? eq(articles.slug, slug)
    : and(eq(articles.slug, slug), eq(articles.status, "published"));

  const [row] = await db.select().from(articles).where(condition).limit(1);
  if (!row) return null;
  const [detail] = await hydrateArticleDetails(db, [row]);
  return detail ?? null;
}

export async function createArticle(
  db: Database,
  d1: D1Database,
  input: ArticleUpsertInput,
  userId: number,
): Promise<ArticleDetail> {
  const cleanHtml = sanitizeArticleHtml(input.contentHtml);
  const plainText = extractPlainText(cleanHtml);
  const readingTimeMin = calculateReadingTime(plainText);
  const slug = await generateUniqueSlug(
    db,
    "articles",
    input.slug?.trim() || input.title,
  );

  const status: ArticleStatus = input.status ?? "draft";
  const publishedAt =
    status === "published" ? (input.publishedAt ?? new Date()) : (input.publishedAt ?? null);

  const [created] = await db
    .insert(articles)
    .values({
      title: input.title,
      slug,
      subtitle: input.subtitle ?? null,
      excerpt: input.excerpt ?? null,
      contentJson: input.contentJson,
      contentHtml: cleanHtml,
      coverMediaId: input.coverMediaId ?? null,
      status,
      publishedAt,
      scheduledAt: input.scheduledAt ?? null,
      authorId: input.authorId ?? userId,
      primaryCategoryId: input.primaryCategoryId ?? null,
      isBreaking: input.isBreaking ?? false,
      isFeatured: input.isFeatured ?? false,
      videoUrl: input.videoUrl ?? null,
      readingTimeMin,
      seoTitle: input.seoTitle ?? null,
      seoDescription: input.seoDescription ?? null,
      ogMediaId: input.ogMediaId ?? null,
      externalId: input.externalId ?? null,
    })
    .returning();

  await syncArticleRelations(
    db,
    created.id,
    input.primaryCategoryId,
    input.categoryIds,
    input.tagIds,
  );

  await syncArticleFts(d1, created);

  const detail = await getArticleById(db, created.id);
  if (!detail) {
    throw new Error(`Failed to load created article ${created.id}`);
  }
  return detail;
}

export async function updateArticle(
  db: Database,
  d1: D1Database,
  id: number,
  input: Partial<ArticleUpsertInput>,
  userId: number,
): Promise<ArticleDetail> {
  const [existing] = await db
    .select()
    .from(articles)
    .where(eq(articles.id, id))
    .limit(1);

  if (!existing) {
    throw new Error(`Article ${id} not found`);
  }

  await db.insert(articleRevisions).values({
    articleId: existing.id,
    title: existing.title,
    contentJson: existing.contentJson,
    savedBy: userId,
  });

  const nextSlug =
    input.slug !== undefined && input.slug.trim().length > 0
      ? await generateUniqueSlug(db, "articles", input.slug.trim(), id)
      : existing.slug;

  const nextHtml =
    input.contentHtml !== undefined
      ? sanitizeArticleHtml(input.contentHtml)
      : existing.contentHtml;

  const nextReadingTime =
    input.contentHtml !== undefined
      ? calculateReadingTime(extractPlainText(nextHtml))
      : existing.readingTimeMin;

  const nextStatus = input.status ?? existing.status;
  let nextPublishedAt =
    input.publishedAt !== undefined ? input.publishedAt : existing.publishedAt;
  if (nextStatus === "published" && !nextPublishedAt) {
    nextPublishedAt = new Date();
  }

  const [updated] = await db
    .update(articles)
    .set({
      title: input.title ?? existing.title,
      slug: nextSlug,
      subtitle: input.subtitle !== undefined ? input.subtitle : existing.subtitle,
      excerpt: input.excerpt !== undefined ? input.excerpt : existing.excerpt,
      contentJson: input.contentJson ?? existing.contentJson,
      contentHtml: nextHtml,
      coverMediaId:
        input.coverMediaId !== undefined
          ? input.coverMediaId
          : existing.coverMediaId,
      status: nextStatus,
      publishedAt: nextPublishedAt,
      scheduledAt:
        input.scheduledAt !== undefined
          ? input.scheduledAt
          : existing.scheduledAt,
      authorId: input.authorId ?? existing.authorId,
      primaryCategoryId:
        input.primaryCategoryId !== undefined
          ? input.primaryCategoryId
          : existing.primaryCategoryId,
      isBreaking:
        input.isBreaking !== undefined ? input.isBreaking : existing.isBreaking,
      isFeatured:
        input.isFeatured !== undefined ? input.isFeatured : existing.isFeatured,
      videoUrl: input.videoUrl !== undefined ? input.videoUrl : existing.videoUrl,
      readingTimeMin: nextReadingTime,
      seoTitle: input.seoTitle !== undefined ? input.seoTitle : existing.seoTitle,
      seoDescription:
        input.seoDescription !== undefined
          ? input.seoDescription
          : existing.seoDescription,
      ogMediaId:
        input.ogMediaId !== undefined ? input.ogMediaId : existing.ogMediaId,
      externalId:
        input.externalId !== undefined ? input.externalId : existing.externalId,
      updatedAt: new Date(),
    })
    .where(eq(articles.id, id))
    .returning();

  if (
    input.categoryIds !== undefined ||
    input.primaryCategoryId !== undefined ||
    input.tagIds !== undefined
  ) {
    await syncArticleRelations(
      db,
      id,
      input.categoryIds !== undefined || input.primaryCategoryId !== undefined
        ? updated.primaryCategoryId
        : undefined,
      input.categoryIds,
      input.tagIds,
    );
  }

  await syncArticleFts(d1, updated);

  const detail = await getArticleById(db, id);
  if (!detail) {
    throw new Error(`Failed to load updated article ${id}`);
  }
  return detail;
}

export async function deleteArticle(
  db: Database,
  d1: D1Database,
  id: number,
): Promise<void> {
  await d1
    .prepare("DELETE FROM articles_fts WHERE article_id = ?")
    .bind(id)
    .run();
  await db.delete(articles).where(eq(articles.id, id));
}

export async function listRevisions(
  db: Database,
  articleId: number,
): Promise<ArticleRevisionWithAuthor[]> {
  const rows = await db
    .select({
      id: articleRevisions.id,
      articleId: articleRevisions.articleId,
      title: articleRevisions.title,
      contentJson: articleRevisions.contentJson,
      savedBy: articleRevisions.savedBy,
      createdAt: articleRevisions.createdAt,
      savedByName: users.name,
    })
    .from(articleRevisions)
    .leftJoin(users, eq(articleRevisions.savedBy, users.id))
    .where(eq(articleRevisions.articleId, articleId))
    .orderBy(desc(articleRevisions.createdAt), desc(articleRevisions.id));

  return rows;
}

export async function restoreRevision(
  db: Database,
  d1: D1Database,
  articleId: number,
  revisionId: number,
  userId: number,
): Promise<ArticleDetail> {
  const [revision] = await db
    .select()
    .from(articleRevisions)
    .where(
      and(
        eq(articleRevisions.id, revisionId),
        eq(articleRevisions.articleId, articleId),
      ),
    )
    .limit(1);

  if (!revision) {
    throw new Error(`Revision ${revisionId} not found for article ${articleId}`);
  }

  const restoredHtml = renderTipTapJsonToHtml(revision.contentJson);

  return updateArticle(
    db,
    d1,
    articleId,
    {
      title: revision.title,
      contentJson: revision.contentJson,
      contentHtml: restoredHtml,
    },
    userId,
  );
}

export async function listArticles(
  db: Database,
  filters: ArticleListFilters = {},
): Promise<{ items: ArticleSummary[]; total: number }> {
  const conditions: SQL[] = [];

  if (filters.status) {
    conditions.push(eq(articles.status, filters.status));
  }
  if (filters.authorId !== undefined) {
    conditions.push(eq(articles.authorId, filters.authorId));
  }
  if (filters.isBreaking !== undefined) {
    conditions.push(eq(articles.isBreaking, filters.isBreaking));
  }
  if (filters.isFeatured !== undefined) {
    conditions.push(eq(articles.isFeatured, filters.isFeatured));
  }
  if (filters.hasVideo) {
    conditions.push(isNotNull(articles.videoUrl));
    conditions.push(ne(articles.videoUrl, ""));
  }

  if (filters.categorySlug) {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, filters.categorySlug))
      .limit(1);
    if (!cat) {
      return { items: [], total: 0 };
    }
    const linkedIds = await db
      .select({ articleId: articleCategories.articleId })
      .from(articleCategories)
      .where(eq(articleCategories.categoryId, cat.id));
    const ids = linkedIds.map((r) => r.articleId);
    if (ids.length === 0) {
      conditions.push(eq(articles.primaryCategoryId, cat.id));
    } else {
      conditions.push(inArray(articles.id, ids));
    }
  }

  if (filters.tagSlug) {
    const [tag] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.slug, filters.tagSlug))
      .limit(1);
    if (!tag) {
      return { items: [], total: 0 };
    }
    const linkedIds = await db
      .select({ articleId: articleTags.articleId })
      .from(articleTags)
      .where(eq(articleTags.tagId, tag.id));
    if (linkedIds.length === 0) {
      return { items: [], total: 0 };
    }
    conditions.push(
      inArray(
        articles.id,
        linkedIds.map((r) => r.articleId),
      ),
    );
  }

  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  const offset = Math.max(filters.offset ?? 0, 0);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)` })
    .from(articles)
    .where(whereExpr);

  const rows = await db
    .select()
    .from(articles)
    .where(whereExpr)
    .orderBy(desc(articles.publishedAt), desc(articles.createdAt), desc(articles.id))
    .limit(limit)
    .offset(offset);

  return {
    items: await hydrateArticleSummaries(db, rows),
    total: Number(countRow?.count ?? 0),
  };
}

/**
 * Sanitize user search text for SQLite FTS5 `MATCH` queries by stripping
 * FTS5 operators/punctuation (`"`, `*`, `-`, `(`, `)`, `:`, etc.) and quoting each term.
 */
function sanitizeFtsQuery(rawQuery: string): string | null {
  const cleaned = rawQuery
    .replace(/["*()\-:^+{}[\]~.,;!?/\\<>@#$%&|=]+/g, " ")
    .trim();

  if (!cleaned) return null;

  const tokens = cleaned
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);

  if (tokens.length === 0) return null;

  return tokens.map((token) => `"${token}"`).join(" ");
}

export async function searchArticlesFts(
  db: Database,
  d1: D1Database,
  query: string,
  limit = 20,
  offset = 0,
): Promise<{ items: ArticleSummary[]; total: number }> {
  const safeQuery = sanitizeFtsQuery(query);
  if (!safeQuery) {
    return { items: [], total: 0 };
  }

  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const safeOffset = Math.max(offset, 0);

  const countRow = await d1
    .prepare(
      `SELECT COUNT(*) as total
       FROM articles_fts f
       INNER JOIN articles a ON a.id = f.article_id
       WHERE articles_fts MATCH ? AND a.status = 'published'`,
    )
    .bind(safeQuery)
    .first<{ total: number }>();

  const total = Number(countRow?.total ?? 0);
  if (total === 0) {
    return { items: [], total: 0 };
  }

  const matchRows = await d1
    .prepare(
      `SELECT f.article_id as articleId
       FROM articles_fts f
       INNER JOIN articles a ON a.id = f.article_id
       WHERE articles_fts MATCH ? AND a.status = 'published'
       ORDER BY rank
       LIMIT ? OFFSET ?`,
    )
    .bind(safeQuery, safeLimit, safeOffset)
    .all<{ articleId: number }>();

  const orderedIds = matchRows.results.map((r) => Number(r.articleId));
  if (orderedIds.length === 0) {
    return { items: [], total };
  }

  const articleRows = await db
    .select()
    .from(articles)
    .where(inArray(articles.id, orderedIds));

  const rowMap = new Map(articleRows.map((a) => [a.id, a]));
  const orderedRows = orderedIds
    .map((id) => rowMap.get(id))
    .filter((row): row is Article => row !== undefined);

  return {
    items: await hydrateArticleSummaries(db, orderedRows),
    total,
  };
}
