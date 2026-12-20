import { desc, eq, sql } from "drizzle-orm";
import {
  Clock,
  Eye,
  FileCheck,
  FileEdit,
  Inbox,
  Mail,
  MessageSquare,
  PenSquare,
  TrendingUp,
} from "lucide-react";
import { data, Form, Link, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import {
  articles,
  categories,
  comments,
  contactSubmissions,
  newsletterSubscribers,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { createArticle } from "~/services/articles.server";
import { ensureCommentsTable } from "~/services/comments.server";
import { listCategories } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin._index";

export function meta() {
  return [{ title: "Dashboard — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  await ensureCommentsTable(env.DB);

  const [
    kpiRows,
    topViewed,
    recentEdits,
    categoryList,
    subscriberRows,
    commentRows,
    unreadInboxRows,
    viewsByCategory,
  ] = await Promise.all([
    db
      .select({
        publishedCount: sql<number>`COALESCE(SUM(CASE WHEN ${articles.status} = 'published' THEN 1 ELSE 0 END), 0)`,
        draftCount: sql<number>`COALESCE(SUM(CASE WHEN ${articles.status} = 'draft' THEN 1 ELSE 0 END), 0)`,
        scheduledCount: sql<number>`COALESCE(SUM(CASE WHEN ${articles.status} = 'scheduled' THEN 1 ELSE 0 END), 0)`,
        totalViews: sql<number>`COALESCE(SUM(${articles.viewCount}), 0)`,
      })
      .from(articles),
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        status: articles.status,
        viewCount: articles.viewCount,
      })
      .from(articles)
      .where(eq(articles.status, "published"))
      .orderBy(desc(articles.viewCount), desc(articles.id))
      .limit(5),
    db
      .select({
        id: articles.id,
        title: articles.title,
        status: articles.status,
        updatedAt: articles.updatedAt,
      })
      .from(articles)
      .orderBy(desc(articles.updatedAt), desc(articles.id))
      .limit(5),
    listCategories(db),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.status, "active")),
    db.select({ count: sql<number>`COUNT(*)` }).from(comments),
    db
      .select({ count: sql<number>`COUNT(*)` })
      .from(contactSubmissions)
      .where(eq(contactSubmissions.status, "unread")),
    db
      .select({
        name: categories.name,
        color: categories.color,
        articleCount: sql<number>`COUNT(${articles.id})`,
        views: sql<number>`COALESCE(SUM(${articles.viewCount}), 0)`,
      })
      .from(categories)
      .leftJoin(articles, eq(articles.primaryCategoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(desc(sql`COALESCE(SUM(${articles.viewCount}), 0)`), desc(sql`COUNT(${articles.id})`))
      .limit(6),
  ]);

  const kpis = kpiRows[0] ?? {
    publishedCount: 0,
    draftCount: 0,
    scheduledCount: 0,
    totalViews: 0,
  };

  return {
    kpis: {
      publishedCount: Number(kpis.publishedCount ?? 0),
      draftCount: Number(kpis.draftCount ?? 0),
      scheduledCount: Number(kpis.scheduledCount ?? 0),
      totalViews: Number(kpis.totalViews ?? 0),
      subscribersCount: Number(subscriberRows[0]?.count ?? 0),
      commentsCount: Number(commentRows[0]?.count ?? 0),
      unreadInboxCount: Number(unreadInboxRows[0]?.count ?? 0),
    },
    viewsByCategory: viewsByCategory.map((row) => ({
      name: row.name,
      color: row.color ?? "#1b365d",
      articleCount: Number(row.articleCount ?? 0),
      views: Number(row.views ?? 0),
    })),
    topViewed,
    recentEdits,
    categories: categoryList,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const title = String(formData.get("title") ?? "").trim();
  const excerpt = String(formData.get("excerpt") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const categoryRaw = String(formData.get("primaryCategoryId") ?? "").trim();
  const primaryCategoryId =
    categoryRaw && Number.isFinite(Number(categoryRaw))
      ? Number(categoryRaw)
      : null;

  if (!title) {
    return data(
      { error: "Headline is required for Quick Draft.", created: null },
      { status: 400 },
    );
  }

  const contentJson = JSON.stringify({
    type: "doc",
    content: body
      ? [{ type: "paragraph", content: [{ type: "text", text: body }] }]
      : [],
  });
  const contentHtml = body ? `<p>${body.replace(/</g, "&lt;")}</p>` : "<p></p>";

  const created = await createArticle(
    db,
    env.DB,
    {
      title,
      excerpt: excerpt || null,
      contentJson,
      contentHtml,
      status: "draft",
      primaryCategoryId,
    },
    user.id,
  );

  return {
    error: null,
    created: {
      id: created.id,
      title: created.title,
    },
  };
}

export default function AdminDashboardPage() {
  const { kpis, viewsByCategory, topViewed, recentEdits, categories } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const maxCategoryViews = Math.max(
    1,
    ...viewsByCategory.map((c) => Math.max(c.views, c.articleCount)),
  );

  const cards = [
    {
      label: "Published Stories",
      value: kpis.publishedCount,
      icon: FileCheck,
      tone: "text-teal-700 bg-teal-50 border-teal-200",
    },
    {
      label: "Drafts in Progress",
      value: kpis.draftCount,
      icon: FileEdit,
      tone: "text-amber-700 bg-amber-50 border-amber-200",
    },
    {
      label: "Scheduled",
      value: kpis.scheduledCount,
      icon: Clock,
      tone: "text-blue-700 bg-blue-50 border-blue-200",
    },
    {
      label: "Total Article Views",
      value: kpis.totalViews.toLocaleString(),
      icon: Eye,
      tone: "text-zinc-700 bg-zinc-100 border-zinc-200",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8 text-start">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-bold text-zinc-950 sm:text-3xl">
            Newsroom Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Live D1 editorial metrics, recent revisions, and quick drafting.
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

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                  {card.label}
                </span>
                <span
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${card.tone}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="mt-3 text-3xl font-bold text-zinc-950">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Audience & Engagement Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          to="/admin/inbox"
          className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300"
        >
          <div>
            <div className="text-xs font-medium text-zinc-500">
              Active Subscribers
            </div>
            <div className="mt-1 text-2xl font-bold text-zinc-950">
              {kpis.subscribersCount}
            </div>
          </div>
          <Mail className="h-5 w-5 text-teal-600" aria-hidden="true" />
        </Link>

        <Link
          to="/admin/comments"
          className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300"
        >
          <div>
            <div className="text-xs font-medium text-zinc-500">Comments</div>
            <div className="mt-1 text-2xl font-bold text-zinc-950">
              {kpis.commentsCount}
            </div>
          </div>
          <MessageSquare className="h-5 w-5 text-indigo-600" aria-hidden="true" />
        </Link>

        <Link
          to="/admin/inbox"
          className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300"
        >
          <div>
            <div className="text-xs font-medium text-zinc-500">
              Unread Messages
            </div>
            <div className="mt-1 text-2xl font-bold text-zinc-950">
              {kpis.unreadInboxCount}
            </div>
          </div>
          <Inbox className="h-5 w-5 text-amber-600" aria-hidden="true" />
        </Link>
      </div>

      {/* Category Performance Chart */}
      {viewsByCategory.length > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-zinc-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-zinc-950">
              Content &amp; Views by Category
            </h2>
          </div>
          <div className="space-y-3">
            {viewsByCategory.map((cat) => {
              const metric = cat.views > 0 ? cat.views : cat.articleCount;
              const pct = Math.max(6, Math.round((metric / maxCategoryViews) * 100));
              return (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-800">{cat.name}</span>
                    <span className="text-zinc-500 tabular-nums">
                      {cat.articleCount} stories · {cat.views.toLocaleString()} views
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: cat.color || "#1b365d",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Quick Draft */}
        <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="text-base font-semibold text-zinc-950">Quick Draft</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Capture a story idea directly into D1 as a draft.
          </p>

          {actionData?.error && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              {actionData.error}
            </div>
          )}

          {actionData?.created && (
            <div
              role="status"
              className="mt-3 flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900"
            >
              <span>Draft &ldquo;{actionData.created.title}&rdquo; saved.</span>
              <Link
                to={`/admin/articles/${actionData.created.id}`}
                className="font-semibold underline"
              >
                Open Editor
              </Link>
            </div>
          )}

          <Form method="post" className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="qd-title"
                className="block text-xs font-medium text-zinc-700"
              >
                Headline
              </label>
              <input
                id="qd-title"
                name="title"
                type="text"
                required
                placeholder="Breaking story headline..."
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="qd-category"
                className="block text-xs font-medium text-zinc-700"
              >
                Category
              </label>
              <select
                id="qd-category"
                name="primaryCategoryId"
                className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              >
                <option value="">Uncategorized</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="qd-excerpt"
                className="block text-xs font-medium text-zinc-700"
              >
                Deck / Summary
              </label>
              <input
                id="qd-excerpt"
                name="excerpt"
                type="text"
                placeholder="Short summary..."
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="qd-body"
                className="block text-xs font-medium text-zinc-700"
              >
                Initial Notes
              </label>
              <textarea
                id="qd-body"
                name="body"
                rows={4}
                placeholder="Write a few opening lines..."
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-zinc-800"
            >
              Save Quick Draft
            </button>
          </Form>
        </section>

        {/* Top Viewed & Recent Edits */}
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-950">
                Top Viewed Articles
              </h2>
              <Link
                to="/admin/articles?status=published"
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                View All
              </Link>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs text-zinc-500">
                    <th className="py-2 font-medium text-start">Headline</th>
                    <th className="py-2 font-medium text-end">Views</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {topViewed.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        className="py-4 text-center text-xs text-zinc-500"
                      >
                        No published articles yet.
                      </td>
                    </tr>
                  ) : (
                    topViewed.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pe-3">
                          <Link
                            to={`/admin/articles/${item.id}`}
                            className="font-medium text-zinc-900 hover:text-teal-700 hover:underline"
                          >
                            {item.title}
                          </Link>
                        </td>
                        <td className="py-2.5 text-end font-mono text-xs text-zinc-600">
                          {item.viewCount.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-950">
                Recent Edits
              </h2>
              <Link
                to="/admin/articles"
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                All Articles
              </Link>
            </div>
            <div className="mt-3 divide-y divide-zinc-100">
              {recentEdits.length === 0 ? (
                <p className="py-4 text-center text-xs text-zinc-500">
                  No articles yet.
                </p>
              ) : (
                recentEdits.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <Link
                      to={`/admin/articles/${item.id}`}
                      className="truncate text-sm font-medium text-zinc-900 hover:text-teal-700 hover:underline"
                    >
                      {item.title}
                    </Link>
                    <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 capitalize">
                      {item.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
