import { eq } from "drizzle-orm";
import { BookOpen, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Form, Link, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { pages, type PageStatus } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { deletePage, listPages } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.pages._index";

export function meta() {
  return [{ title: "Pages — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);
  const pageList = await listPages(db);

  return { pages: pageList, user };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const pageId = Number.parseInt(String(formData.get("id") ?? ""), 10);

  if (!Number.isFinite(pageId) || pageId <= 0) {
    return { error: "Invalid page ID." };
  }

  const [existing] = await db
    .select()
    .from(pages)
    .where(eq(pages.id, pageId))
    .limit(1);

  if (!existing) {
    return { error: "Page not found." };
  }

  if (intent === "delete") {
    await deletePage(db, pageId);
    await purgeContentCache(env.CACHE_KV, { pageSlugs: [existing.slug] });
    return { ok: true, message: `Deleted "${existing.title}".` };
  }

  if (intent === "toggle_status") {
    const nextStatus: PageStatus =
      existing.status === "published" ? "draft" : "published";
    await db
      .update(pages)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(pages.id, pageId));
    await purgeContentCache(env.CACHE_KV, { pageSlugs: [existing.slug] });
    return {
      ok: true,
      message: `Page "${existing.title}" marked as ${nextStatus}.`,
    };
  }

  return { error: "Unknown action." };
}

export default function AdminPagesIndexRoute() {
  const { pages: pageList } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            Static Pages
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Manage About, Contact, Editorial Standards, and custom landing pages.
          </p>
        </div>

        <Link
          to="/admin/pages/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Page</span>
        </Link>
      </div>

      {actionData && "error" in actionData && actionData.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionData.error}
        </div>
      )}

      {actionData && "message" in actionData && actionData.message && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {actionData.message}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-start text-sm">
            <thead className="bg-zinc-50 text-xs font-semibold text-zinc-500 uppercase">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Template</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 bg-white">
              {pageList.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    <BookOpen className="mx-auto mb-2 h-8 w-8 text-zinc-300" />
                    No pages yet. Create your first static page.
                  </td>
                </tr>
              ) : (
                pageList.map((page) => (
                  <tr key={page.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 font-medium text-zinc-950">
                      <Link
                        to={`/admin/pages/${page.id}`}
                        className="hover:text-teal-700 hover:underline"
                      >
                        {page.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-600">
                      /page/{page.slug}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-600 capitalize">
                      {page.template.replace("_", " ")}
                    </td>
                    <td className="px-4 py-3">
                      <Form method="post" className="inline">
                        <input
                          type="hidden"
                          name="intent"
                          value="toggle_status"
                        />
                        <input type="hidden" name="id" value={page.id} />
                        <button
                          type="submit"
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                            page.status === "published"
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
                          }`}
                        >
                          {page.status}
                        </button>
                      </Form>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {page.status === "published" && (
                          <a
                            href={`/page/${page.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>View</span>
                          </a>
                        )}
                        <Link
                          to={`/admin/pages/${page.id}`}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          Edit
                        </Link>
                        <Form method="post" className="inline">
                          <input type="hidden" name="intent" value="delete" />
                          <input type="hidden" name="id" value={page.id} />
                          <button
                            type="submit"
                            aria-label={`Delete ${page.title}`}
                            className="inline-flex items-center rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </Form>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
