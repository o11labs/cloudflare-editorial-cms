import { Plus, Trash2 } from "lucide-react";
import { Form, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { deleteTag, listTags, upsertTag } from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.tags";

export function meta() {
  return [{ title: "Tags — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);
  const tagList = await listTags(db);

  return { tags: tagList, user };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "create");

  if (intent === "delete") {
    const id = Number.parseInt(String(formData.get("id") ?? ""), 10);
    if (!Number.isFinite(id) || id <= 0) {
      return { error: "Invalid tag ID." };
    }
    await deleteTag(db, id);
    await purgeContentCache(env.CACHE_KV);
    return { ok: true, message: "Tag deleted and cache purged." };
  }

  const rawId = String(formData.get("id") ?? "").trim();
  const id = rawId ? Number.parseInt(rawId, 10) : undefined;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    return { error: "Tag name is required." };
  }
  const slug = String(formData.get("slug") ?? "").trim() || undefined;

  const saved = await upsertTag(db, { id, name, slug });
  await purgeContentCache(env.CACHE_KV);
  return { ok: true, message: `Saved tag "${saved.name}".` };
}

export default function AdminTagsRoute() {
  const { tags: tagList } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-6">
      <div className="text-start">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Tags</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Manage topic tags used for cross-story discovery and archive pages.
        </p>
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

      <Form
        method="post"
        className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm"
      >
        <input type="hidden" name="intent" value="create" />
        <input
          type="text"
          name="name"
          required
          placeholder="Tag name..."
          className="flex-1 min-w-48 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
        />
        <input
          type="text"
          name="slug"
          placeholder="Slug (optional)"
          className="w-48 rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add Tag</span>
        </button>
      </Form>

      <div className="space-y-2.5">
        {tagList.map((tag) => (
          <div
            key={tag.id}
            className="rounded-xl border border-zinc-200 bg-white p-3.5 shadow-sm"
          >
            <Form
              method="post"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <input type="hidden" name="id" value={tag.id} />
              <div className="flex flex-1 flex-wrap items-center gap-3">
                <input
                  type="text"
                  name="name"
                  required
                  defaultValue={tag.name}
                  className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm font-medium"
                />
                <input
                  type="text"
                  name="slug"
                  defaultValue={tag.slug}
                  className="rounded-md border border-zinc-300 px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  name="intent"
                  value="update"
                  className="rounded-md border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
                >
                  Save
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="delete"
                  aria-label={`Delete ${tag.name}`}
                  className="rounded-md border border-red-200 px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </Form>
          </div>
        ))}
      </div>
    </div>
  );
}
