import { CheckCircle2, EyeOff, MessageSquare, Trash2 } from "lucide-react";
import { Form, Link, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { commentStatuses, type CommentStatus } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import {
  deleteComment,
  listAllCommentsForAdmin,
  updateCommentStatus,
} from "~/services/comments.server";
import type { Route } from "./+types/admin.comments";

export function meta() {
  return [{ title: "Comments — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const url = new URL(request.url);
  const rawStatus = url.searchParams.get("status");
  const statusFilter = commentStatuses.includes(rawStatus as CommentStatus)
    ? (rawStatus as CommentStatus)
    : undefined;

  const items = await listAllCommentsForAdmin(db, env.DB, statusFilter);
  return { items, statusFilter: statusFilter ?? "all" };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const fd = await request.formData();
  const intent = String(fd.get("intent") ?? "");
  const id = Number.parseInt(String(fd.get("id") ?? ""), 10);

  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, message: "Invalid comment ID." };
  }

  if (intent === "approve") {
    await updateCommentStatus(db, env.DB, id, "approved");
    return { ok: true, message: "Comment approved." };
  }

  if (intent === "hide") {
    await updateCommentStatus(db, env.DB, id, "hidden");
    return { ok: true, message: "Comment hidden." };
  }

  if (intent === "delete") {
    await deleteComment(db, env.DB, id);
    return { ok: true, message: "Comment deleted." };
  }

  return { ok: false, message: "Unknown action." };
}

export default function AdminCommentsRoute() {
  const { items, statusFilter } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            Comments
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Moderate reader discussions and threaded replies across published articles.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs font-medium">
          {(["all", "approved", "pending", "hidden"] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <Link
                key={tab}
                to={tab === "all" ? "/admin/comments" : `/admin/comments?status=${tab}`}
                className={`rounded-md px-3 py-1.5 capitalize transition ${
                  active
                    ? "bg-zinc-950 text-white"
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {tab}
              </Link>
            );
          })}
        </div>
      </div>

      {actionData?.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white shadow-sm">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <MessageSquare className="h-8 w-8 text-zinc-300" />
            <p className="mt-2 text-sm text-zinc-500">
              No comments match this filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 text-start">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-zinc-900">
                      {item.authorName}
                    </span>
                    <span className="text-zinc-400">({item.authorEmail})</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-medium capitalize ${
                        item.status === "approved"
                          ? "bg-emerald-50 text-emerald-700"
                          : item.status === "hidden"
                            ? "bg-zinc-100 text-zinc-600"
                            : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.parentId && (
                      <span className="text-zinc-400">
                        Reply to #{item.parentId}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 whitespace-pre-line text-sm text-zinc-800">
                    {item.content}
                  </p>

                  <div className="mt-2 text-xs text-zinc-500">
                    On{" "}
                    <Link
                      to={`/article/${item.articleSlug}`}
                      target="_blank"
                      className="font-medium text-teal-700 hover:underline"
                    >
                      {item.articleTitle}
                    </Link>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.status !== "approved" && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="approve" />
                      <input type="hidden" name="id" value={item.id} />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                    </Form>
                  )}

                  {item.status !== "hidden" && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="hide" />
                      <input type="hidden" name="id" value={item.id} />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Hide</span>
                      </button>
                    </Form>
                  )}

                  <Form method="post">
                    <input type="hidden" name="intent" value="delete" />
                    <input type="hidden" name="id" value={item.id} />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </Form>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
