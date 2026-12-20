import { desc, eq } from "drizzle-orm";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Clock, Plus } from "lucide-react";
import { Link, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { articles, users } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import type { Route } from "./+types/admin.calendar";

export function meta() {
  return [{ title: "Editorial Calendar — Editorial Studio" }];
}

function formatMonthParam(year: number, monthZero: number): string {
  return `${year}-${String(monthZero + 1).padStart(2, "0")}`;
}

function parseMonthParam(raw: string | null): { year: number; month: number } {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    const [yStr, mStr] = raw.split("-");
    const year = Number.parseInt(yStr!, 10);
    const month = Number.parseInt(mStr!, 10) - 1;
    if (year >= 2000 && year <= 2100 && month >= 0 && month <= 11) {
      return { year, month };
    }
  }
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() };
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);
  const url = new URL(request.url);
  const { year, month } = parseMonthParam(url.searchParams.get("month"));

  const baseQuery = db
    .select({
      id: articles.id,
      title: articles.title,
      status: articles.status,
      publishedAt: articles.publishedAt,
      scheduledAt: articles.scheduledAt,
      updatedAt: articles.updatedAt,
      authorId: articles.authorId,
      authorName: users.name,
    })
    .from(articles)
    .leftJoin(users, eq(articles.authorId, users.id));

  const rows =
    user.role === "author"
      ? await baseQuery
          .where(eq(articles.authorId, user.id))
          .orderBy(desc(articles.updatedAt))
          .limit(200)
      : await baseQuery.orderBy(desc(articles.updatedAt)).limit(200);

  return {
    year,
    month,
    items: rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      authorName: r.authorName ?? "Staff",
      targetIso: (
        r.scheduledAt ??
        r.publishedAt ??
        r.updatedAt
      ).toISOString(),
      hasExplicitSchedule: Boolean(r.scheduledAt || r.publishedAt),
    })),
  };
}

const STATUS_BADGE: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-700 border-emerald-200",
  scheduled: "bg-blue-50 text-blue-700 border-blue-200",
  review: "bg-amber-50 text-amber-800 border-amber-200",
  draft: "bg-zinc-100 text-zinc-700 border-zinc-200",
  archived: "bg-zinc-100 text-zinc-500 border-zinc-200",
};

export default function AdminCalendarRoute() {
  const { year, month, items } = useLoaderData<typeof loader>();

  const firstDay = new Date(Date.UTC(year, month, 1));
  const startWeekday = firstDay.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const prevMonthDate = new Date(Date.UTC(year, month - 1, 1));
  const nextMonthDate = new Date(Date.UTC(year, month + 1, 1));
  const prevParam = formatMonthParam(
    prevMonthDate.getUTCFullYear(),
    prevMonthDate.getUTCMonth(),
  );
  const nextParam = formatMonthParam(
    nextMonthDate.getUTCFullYear(),
    nextMonthDate.getUTCMonth(),
  );
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(firstDay);

  const byDay = new Map<number, typeof items>();
  for (const item of items) {
    const d = new Date(item.targetIso);
    if (d.getUTCFullYear() === year && d.getUTCMonth() === month) {
      const day = d.getUTCDate();
      const list = byDay.get(day) ?? [];
      list.push(item);
      byDay.set(day, list);
    }
  }

  const unscheduledQueue = items.filter(
    (item) => item.status === "draft" || item.status === "review",
  );

  const cells: Array<number | null> = [
    ...Array.from({ length: startWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return (
    <div className="space-y-6 text-start">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-950">
            <CalendarIcon className="h-6 w-6 text-blue-600" aria-hidden="true" />
            <span>Editorial Calendar</span>
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Plan scheduled releases, review deadlines, and recently published
            dispatches across the month.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={`/admin/calendar?month=${prevParam}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-[140px] text-center text-sm font-semibold text-zinc-950">
            {monthLabel}
          </span>
          <Link
            to={`/admin/calendar?month=${nextParam}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
          <Link
            to="/admin/articles/new"
            className="ms-2 inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Story</span>
          </Link>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Calendar Grid */}
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm xl:col-span-9">
          <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50 text-center text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="py-2.5">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-zinc-200">
            {cells.map((day, idx) => {
              const dayItems = day ? (byDay.get(day) ?? []) : [];
              return (
                <div
                  key={idx}
                  className={`min-h-[110px] p-2 ${
                    day ? "bg-white" : "bg-zinc-50/70"
                  }`}
                >
                  {day && (
                    <>
                      <div className="mb-1.5 text-xs font-semibold text-zinc-500 tabular-nums">
                        {day}
                      </div>
                      <div className="space-y-1">
                        {dayItems.slice(0, 3).map((item) => (
                          <Link
                            key={item.id}
                            to={`/admin/articles/${item.id}`}
                            className={`block truncate rounded border px-1.5 py-1 text-[11px] font-medium transition hover:opacity-80 ${
                              STATUS_BADGE[item.status] ?? STATUS_BADGE.draft
                            }`}
                            title={`${item.title} (${item.status})`}
                          >
                            {item.title}
                          </Link>
                        ))}
                        {dayItems.length > 3 && (
                          <div className="text-[10px] font-semibold text-zinc-500">
                            +{dayItems.length - 3} more
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Draft & Review Queue */}
        <aside className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm xl:col-span-3">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
              <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span>Drafts &amp; Review</span>
            </h2>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-bold text-zinc-700 tabular-nums">
              {unscheduledQueue.length}
            </span>
          </div>

          {unscheduledQueue.length === 0 ? (
            <p className="py-4 text-xs text-zinc-500">
              No pending drafts or review items right now.
            </p>
          ) : (
            <div className="max-h-[520px] space-y-2 overflow-y-auto">
              {unscheduledQueue.map((item) => (
                <Link
                  key={item.id}
                  to={`/admin/articles/${item.id}`}
                  className="block rounded-lg border border-zinc-200 p-2.5 transition hover:border-blue-300 hover:bg-blue-50/30"
                >
                  <div className="line-clamp-2 text-xs font-semibold text-zinc-900">
                    {item.title}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="capitalize">{item.authorName}</span>
                    <span
                      className={`rounded-full border px-1.5 py-0.2 capitalize ${
                        STATUS_BADGE[item.status] ?? STATUS_BADGE.draft
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
