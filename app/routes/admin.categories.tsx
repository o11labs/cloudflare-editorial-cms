import { eq } from "drizzle-orm";
import { Plus, Trash2 } from "lucide-react";
import { Form, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { categories } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import {
  deleteCategory,
  listCategories,
  upsertCategory,
} from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.categories";

export function meta() {
  return [{ title: "Categories — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);
  const categoryList = await listCategories(db);

  return { categories: categoryList, user };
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
      return { error: "Invalid category ID." };
    }
    await deleteCategory(db, id);
    await purgeContentCache(env.CACHE_KV);
    return { ok: true, message: "Category deleted and cache purged." };
  }

  const rawId = String(formData.get("id") ?? "").trim();
  const id = rawId ? Number.parseInt(rawId, 10) : undefined;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    return { error: "Category name is required." };
  }

  const slug = String(formData.get("slug") ?? "").trim() || undefined;
  let description: string | null;
  if (formData.has("description")) {
    description = String(formData.get("description") ?? "").trim() || null;
  } else if (id !== undefined) {
    const [existingCat] = await db
      .select({ description: categories.description })
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1);
    description = existingCat?.description ?? null;
  } else {
    description = null;
  }
  const color = String(formData.get("color") ?? "").trim() || null;
  const icon = String(formData.get("icon") ?? "").trim() || null;
  const sortOrderRaw = Number.parseInt(
    String(formData.get("sortOrder") ?? "0"),
    10,
  );
  const sortOrder = Number.isFinite(sortOrderRaw) ? sortOrderRaw : 0;
  const showInNav =
    formData.get("showInNav") === "on" || formData.get("showInNav") === "true";

  const saved = await upsertCategory(db, {
    id,
    name,
    slug,
    description,
    color,
    icon,
    sortOrder,
    showInNav,
  });

  await purgeContentCache(env.CACHE_KV, { categorySlugs: [saved.slug] });

  return { ok: true, message: `Saved category "${saved.name}".` };
}

export default function AdminCategoriesRoute() {
  const { categories: categoryList } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <div className="space-y-6">
      <div className="text-start">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          Categories
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Organize editorial sections, navigation visibility, colors, and sort
          order.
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

      {/* Create category */}
      <Form
        method="post"
        className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4"
      >
        <input type="hidden" name="intent" value="create" />
        <h2 className="text-sm font-semibold text-zinc-900">Add Category</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <input
            type="text"
            name="name"
            required
            placeholder="Name (e.g. Technology)"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            name="slug"
            placeholder="Slug (optional)"
            className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            name="color"
            defaultValue="#0f766e"
            placeholder="#0f766e"
            className="rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
          />
          <input
            type="text"
            name="icon"
            placeholder="Icon name (e.g. cpu)"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <input
            type="text"
            name="description"
            placeholder="Description..."
            className="sm:col-span-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
          />
          <div className="flex items-center gap-4">
            <input
              type="number"
              name="sortOrder"
              defaultValue={categoryList.length}
              className="w-24 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
              <input type="checkbox" name="showInNav" defaultChecked />
              <span>Show in Nav</span>
            </label>
          </div>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add Category</span>
        </button>
      </Form>

      {/* Existing categories */}
      <div className="space-y-3">
        {categoryList.map((cat) => (
          <div
            key={cat.id}
            className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm"
          >
            <Form
              method="post"
              className="grid items-center gap-3 sm:grid-cols-2 lg:grid-cols-8"
            >
              <input type="hidden" name="id" value={cat.id} />

              <input
                type="text"
                name="name"
                required
                defaultValue={cat.name}
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm font-medium"
              />
              <input
                type="text"
                name="slug"
                defaultValue={cat.slug}
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 font-mono text-xs"
              />
              <input
                type="text"
                name="description"
                defaultValue={cat.description ?? ""}
                placeholder="Description..."
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                name="color"
                defaultValue={cat.color ?? ""}
                placeholder="#0f766e"
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 font-mono text-xs"
              />
              <input
                type="text"
                name="icon"
                defaultValue={cat.icon ?? ""}
                placeholder="icon"
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                name="sortOrder"
                defaultValue={cat.sortOrder}
                className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700">
                <input
                  type="checkbox"
                  name="showInNav"
                  defaultChecked={cat.showInNav}
                />
                <span>In Nav</span>
              </label>
              <div className="flex items-center justify-end gap-2">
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
                  aria-label={`Delete ${cat.name}`}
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
