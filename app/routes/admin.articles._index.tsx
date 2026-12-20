import { and, desc, eq, inArray, like, or, type SQL } from "drizzle-orm";
import { ExternalLink, PenSquare, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { Form, Link, useActionData, useFetcher, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import {
  articleCategories,
  articles,
  articleStatuses,
  categories,
  users,
  type ArticleStatus,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { deleteArticle, updateArticle } from "~/services/articles.server";
import { listCategories } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.articles._index";

export function meta() {
  return [{ title: "Articles — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status")?.trim() ?? "";
  const categoryParam = url.searchParams.get("category")?.trim() ?? "";
  const qParam = url.searchParams.get("q")?.trim() ?? "";

  const conditions: SQL[] = [];

  if (
    statusParam &&
    (articleStatuses as readonly string[]).includes(statusParam)
  ) {
    conditions.push(eq(articles.status, statusParam as ArticleStatus));
  }

  if (categoryParam) {
    const [cat] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, categoryParam))
      .limit(1);

    if (cat) {
      const linked = await db
        .select({ articleId: articleCategories.articleId })
        .from(articleCategories)
        .where(eq(articleCategories.categoryId, cat.id));
      const ids = linked.map((r) => r.articleId);
      if (ids.length > 0) {
        const catCond = or(
          eq(articles.primaryCategoryId, cat.id),
          inArray(articles.id, ids),
        );
        if (catCond) conditions.push(catCond);
      } else {
        conditions.push(eq(articles.primaryCategoryId, cat.id));
      }
    } else {
      return {
        items: [],
        categories: await listCategories(db),
        filters: { status: statusParam, category: categoryParam, q: qParam },
        user,
      };
    }
  }

  if (qParam) {
    const pattern = `%${qParam}%`;
    const searchCond = or(
      like(articles.title, pattern),
      like(articles.slug, pattern),
    );
    if (searchCond) conditions.push(searchCond);
  }

  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;

  const [rows, categoryList] = await Promise.all([
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        status: articles.status,
        viewCount: articles.viewCount,
        updatedAt: articles.updatedAt,
        publishedAt: articles.publishedAt,
        authorId: articles.authorId,
        authorName: users.name,
        primaryCategoryId: articles.primaryCategoryId,
        categoryName: categories.name,
      })
      .from(articles)
      .leftJoin(users, eq(articles.authorId, users.id))
      .leftJoin(categories, eq(articles.primaryCategoryId, categories.id))
      .where(whereExpr)
      .orderBy(desc(articles.updatedAt), desc(articles.id))
      .limit(100),
    listCategories(db),
  ]);

  return {
    items: rows,
    categories: categoryList,
    filters: { status: statusParam, category: categoryParam, q: qParam },
    user,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  if (intent === "quick_edit") {
    const id = Number.parseInt(String(formData.get("id") ?? ""), 10);
    const title = String(formData.get("title") ?? "").trim();
    const rawStatus = String(formData.get("status") ?? "draft");
    const rawCatId = String(formData.get("primaryCategoryId") ?? "").trim();
    const primaryCategoryId = rawCatId ? Number.parseInt(rawCatId, 10) : null;

    if (!Number.isFinite(id) || id <= 0 || !title) {
      return { ok: false, message: "Valid article ID and headline are required." };
    }
    const status: ArticleStatus = (articleStatuses as readonly string[]).includes(rawStatus)
      ? (rawStatus as ArticleStatus)
      : "draft";
    if (
      user.role === "author" &&
      (status === "published" || status === "scheduled")
    ) {
      return new Response("Forbidden: authors cannot publish or schedule", {
        status: 403,
      });
    }

    const [existing] = await db
      .select({ id: articles.id, slug: articles.slug, authorId: articles.authorId })
      .from(articles)
      .where(eq(articles.id, id))
      .limit(1);
    if (!existing) {
      return { ok: false, message: "Article not found." };
    }
    if (user.role === "author" && existing.authorId !== user.id) {
      return new Response("Forbidden", { status: 403 });
    }

    await updateArticle(
      db,
      env.DB,
      id,
      {
        title,
        status,
        primaryCategoryId:
          primaryCategoryId && Number.isFinite(primaryCategoryId)
            ? primaryCategoryId
            : null,
      },
      user.id,
    );
    await purgeContentCache(env.CACHE_KV, { articleSlugs: [existing.slug] });
    return { ok: true, message: `Quick-updated "${title}".` };
  }

  const bulkAction = String(formData.get("bulkAction") ?? "");
  const ids = formData
    .getAll("articleIds")
    .map((v) => Number(v))
    .filter((id) => Number.isFinite(id) && id > 0);

  if (ids.length === 0) {
    return { ok: false, message: "Select at least one article." };
  }

  if (bulkAction === "publish" && user.role === "author") {
    return new Response("Forbidden: authors cannot publish articles", {
      status: 403,
    });
  }

  const targets = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      authorId: articles.authorId,
    })
    .from(articles)
    .where(inArray(articles.id, ids));

  if (
    user.role === "author" &&
    targets.some((item) => item.authorId !== user.id)
  ) {
    return new Response(
      "Forbidden: authors can only modify their own articles",
      { status: 403 },
    );
  }

  const slugs = targets.map((t) => t.slug);

  if (bulkAction === "delete") {
    for (const target of targets) {
      await deleteArticle(db, env.DB, target.id);
    }
    await purgeContentCache(env.CACHE_KV, { articleSlugs: slugs });
    return {
      ok: true,
      message: `Deleted ${targets.length} article(s).`,
    };
  }

  const statusMap: Record<string, ArticleStatus> = {
    publish: "published",
    draft: "draft",
    archive: "archived",
  };
  const nextStatus = statusMap[bulkAction];
  if (!nextStatus) {
    return { ok: false, message: "Unsupported bulk action." };
  }

  for (const target of targets) {
    await updateArticle(
      db,
      env.DB,
      target.id,
      { status: nextStatus },
      user.id,
    );
  }
  await purgeContentCache(env.CACHE_KV, { articleSlugs: slugs });

  return {
    ok: true,
    message: `Updated ${targets.length} article(s) to ${nextStatus}.`,
  };
}

export default function AdminArticlesIndexPage() {
  const { items, categories: categoryList, filters, user } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const quickFetcher = useFetcher<typeof action>();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [quickEditItem, setQuickEditItem] = useState<(typeof items)[number] | null>(
    null,
  );
  const [qeTitle, setQeTitle] = useState("");
  const [qeStatus, setQeStatus] = useState<ArticleStatus>("draft");
  const [qeCategoryId, setQeCategoryId] = useState<string>("");

  const allSelected =
    items.length > 0 && selectedIds.length === items.length;

  function toggleAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((item) => item.id));
    }
  }

  function toggleOne(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 text-start">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-zinc-950 sm:text-3xl">
            Articles
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Filter, search, and bulk-manage stories across all editorial states.
          </p>
        </div>
        <Link
          to="/admin/articles/new"
          className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800"
        >
          <PenSquare className="h-4 w-4" />
          <span>New Article</span>
        </Link>
      </div>

      {/* Filters */}
      <Form
        method="get"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
      >
        <div className="min-w-[200px] flex-1">
          <label
            htmlFor="filter-q"
            className="block text-xs font-medium text-zinc-600"
          >
            Search
          </label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="filter-q"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder="Headline or slug..."
              className="w-full rounded-lg border border-zinc-300 py-2 ps-9 pe-3 text-sm focus:border-zinc-950 focus:outline-none"
            />
          </div>
        </div>

        <div className="w-44">
          <label
            htmlFor="filter-status"
            className="block text-xs font-medium text-zinc-600"
          >
            Status
          </label>
          <select
            id="filter-status"
            name="status"
            defaultValue={filters.status}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
          >
            <option value="">All Statuses</option>
            {articleStatuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="w-48">
          <label
            htmlFor="filter-category"
            className="block text-xs font-medium text-zinc-600"
          >
            Category
          </label>
          <select
            id="filter-category"
            name="category"
            defaultValue={filters.category}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
          >
            <option value="">All Categories</option>
            {categoryList.map((cat) => (
              <option key={cat.id} value={cat.slug}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
        >
          Apply
        </button>
      </Form>

      {(actionData?.message || quickFetcher.data?.message) && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            (quickFetcher.data?.ok ?? actionData?.ok)
              ? "border-teal-200 bg-teal-50 text-teal-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {quickFetcher.data?.message ?? actionData?.message}
        </div>
      )}

      {quickEditItem && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-xs font-bold tracking-wider text-blue-900 uppercase">
              Quick Edit — #{quickEditItem.id}
            </div>
            <button
              type="button"
              onClick={() => setQuickEditItem(null)}
              className="text-xs font-semibold text-zinc-600 hover:text-zinc-950"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={qeTitle}
              onChange={(e) => setQeTitle(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm sm:col-span-6"
              placeholder="Headline"
            />
            <select
              value={qeCategoryId}
              onChange={(e) => setQeCategoryId(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
            >
              <option value="">No Category</option>
              {categoryList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={qeStatus}
              onChange={(e) => setQeStatus(e.target.value as ArticleStatus)}
              className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs capitalize sm:col-span-2"
            >
              {articleStatuses.map((s) => (
                <option
                  key={s}
                  value={s}
                  disabled={
                    user.role === "author" &&
                    (s === "published" || s === "scheduled")
                  }
                >
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const fd = new FormData();
                fd.set("intent", "quick_edit");
                fd.set("id", String(quickEditItem.id));
                fd.set("title", qeTitle);
                fd.set("status", qeStatus);
                fd.set("primaryCategoryId", qeCategoryId);
                quickFetcher.submit(fd, { method: "post" });
                setQuickEditItem(null);
              }}
              className="rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 sm:col-span-1"
            >
              Save
            </button>
          </div>
        </div>
      )}

      {/* Bulk actions + Table */}
      <Form
        method="post"
        className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-3">
          <div className="text-xs font-medium text-zinc-600">
            {selectedIds.length} selected · {items.length} shown
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              name="bulkAction"
              defaultValue=""
              className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium focus:border-zinc-950 focus:outline-none"
            >
              <option value="" disabled>
                Bulk Actions...
              </option>
              {user.role !== "author" && (
                <option value="publish">Publish Selected</option>
              )}
              <option value="draft">Move to Draft</option>
              <option value="archive">Archive Selected</option>
              <option value="delete">Delete Selected</option>
            </select>
            <button
              type="submit"
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5 hidden" />
              <span>Run</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-xs text-zinc-500">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all articles"
                  />
                </th>
                <th className="px-4 py-3 font-medium text-start">Headline</th>
                <th className="px-4 py-3 font-medium text-start">Category</th>
                <th className="px-4 py-3 font-medium text-start">Author</th>
                <th className="px-4 py-3 font-medium text-start">Status</th>
                <th className="px-4 py-3 font-medium text-end">Views</th>
                <th className="px-4 py-3 font-medium text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-10 text-center text-sm text-zinc-500"
                  >
                    No articles match your filters.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        name="articleIds"
                        value={item.id}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleOne(item.id)}
                        aria-label={`Select ${item.title}`}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/admin/articles/${item.id}`}
                        className="font-semibold text-zinc-950 hover:text-teal-700 hover:underline"
                      >
                        {item.title}
                      </Link>
                      <div className="text-xs text-zinc-500">/{item.slug}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-700">
                      {item.categoryName || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-700">
                      {item.authorName || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          item.status === "published"
                            ? "bg-teal-100 text-teal-800"
                            : item.status === "scheduled"
                              ? "bg-blue-100 text-blue-800"
                              : item.status === "review"
                                ? "bg-purple-100 text-purple-800"
                                : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-xs text-zinc-600">
                      {item.viewCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setQuickEditItem(item);
                            setQeTitle(item.title);
                            setQeStatus(item.status);
                            setQeCategoryId(
                              item.primaryCategoryId
                                ? String(item.primaryCategoryId)
                                : "",
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Quick</span>
                        </button>
                        <Link
                          to={`/admin/articles/${item.id}`}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          Edit
                        </Link>
                        {item.status === "published" && (
                          <a
                            href={`/article/${item.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                            title="View public article"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Form>
    </div>
  );
}
