import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { data, Form, useActionData, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { menuLocations, type MenuLocation } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { sanitizeMenuUrl } from "~/lib/sanitize.server";
import {
  getMenuByLocation,
  saveMenu,
  type MenuItemInput,
} from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.menus";

export function meta() {
  return [{ title: "Menus — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const [header, footer, social] = await Promise.all([
    getMenuByLocation(db, "header"),
    getMenuByLocation(db, "footer"),
    getMenuByLocation(db, "social"),
  ]);

  return {
    menus: {
      header: header?.items ?? [],
      footer: footer?.items ?? [],
      social: social?.items ?? [],
    },
    user,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const rawLocation = String(formData.get("location") ?? "");
  if (!(menuLocations as readonly string[]).includes(rawLocation)) {
    return { error: "Invalid menu location." };
  }
  const location = rawLocation as MenuLocation;

  const itemsJson = String(formData.get("itemsJson") ?? "[]");
  let parsed: unknown;
  try {
    parsed = JSON.parse(itemsJson);
  } catch {
    return { error: "Invalid items JSON payload." };
  }

  if (!Array.isArray(parsed)) {
    return { error: "Menu items must be an array." };
  }

  const normalized: MenuItemInput[] = [];
  for (let idx = 0; idx < parsed.length; idx += 1) {
    const raw = parsed[idx];
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const label = String(item.label ?? "").trim();
    const rawUrl = String(item.urlOrRef ?? "").trim();
    if (!label || !rawUrl) continue;

    const safeUrl = sanitizeMenuUrl(rawUrl);
    if (!safeUrl) {
      return data(
        {
          error: `Invalid URL for "${label}": only http:, https:, /, or # links are allowed.`,
        },
        { status: 400 },
      );
    }

    normalized.push({
      label,
      urlOrRef: safeUrl,
      target: String(item.target ?? "_self") === "_blank" ? "_blank" : "_self",
      sortOrder: typeof item.sortOrder === "number" ? item.sortOrder : idx,
    });
  }

  await saveMenu(db, location, normalized);
  await purgeContentCache(env.CACHE_KV);

  return {
    ok: true,
    message: `Saved ${location} menu (${normalized.length} items) and purged cache.`,
  };
}

interface EditableMenuItem {
  label: string;
  urlOrRef: string;
  target: "_self" | "_blank";
  sortOrder: number;
}

export default function AdminMenusRoute() {
  const { menus: initialMenus } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const [activeLoc, setActiveLoc] = useState<MenuLocation>("header");

  const [itemsByLoc, setItemsByLoc] = useState<
    Record<MenuLocation, EditableMenuItem[]>
  >({
    header: initialMenus.header.map((i, idx) => ({
      label: i.label,
      urlOrRef: i.urlOrRef,
      target: i.target === "_blank" ? "_blank" : "_self",
      sortOrder: i.sortOrder ?? idx,
    })),
    footer: initialMenus.footer.map((i, idx) => ({
      label: i.label,
      urlOrRef: i.urlOrRef,
      target: i.target === "_blank" ? "_blank" : "_self",
      sortOrder: i.sortOrder ?? idx,
    })),
    social: initialMenus.social.map((i, idx) => ({
      label: i.label,
      urlOrRef: i.urlOrRef,
      target: i.target === "_blank" ? "_blank" : "_self",
      sortOrder: i.sortOrder ?? idx,
    })),
  });

  const currentItems = itemsByLoc[activeLoc];

  function updateItems(next: EditableMenuItem[]) {
    setItemsByLoc((prev) => ({
      ...prev,
      [activeLoc]: next.map((item, idx) => ({ ...item, sortOrder: idx })),
    }));
  }

  function addItem() {
    updateItems([
      ...currentItems,
      { label: "", urlOrRef: "/", target: "_self", sortOrder: currentItems.length },
    ]);
  }

  function moveItem(index: number, delta: -1 | 1) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= currentItems.length) return;
    const copy = [...currentItems];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved!);
    updateItems(copy);
  }

  return (
    <div className="space-y-6">
      <div className="text-start">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          Navigation Menus
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Configure header, footer, and social links displayed across the public
          theme.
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

      <div className="flex gap-2 border-b border-zinc-200 pb-2">
        {menuLocations.map((loc) => (
          <button
            key={loc}
            type="button"
            onClick={() => setActiveLoc(loc)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${
              activeLoc === loc
                ? "bg-zinc-950 text-white"
                : "bg-white text-zinc-700 hover:bg-zinc-100"
            }`}
          >
            {loc} Menu ({itemsByLoc[loc].length})
          </button>
        ))}
      </div>

      <Form
        method="post"
        className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4"
      >
        <input type="hidden" name="location" value={activeLoc} />
        <input
          type="hidden"
          name="itemsJson"
          value={JSON.stringify(currentItems)}
        />

        <div className="space-y-3">
          {currentItems.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">
              No items in {activeLoc} menu yet.
            </p>
          ) : (
            currentItems.map((item, idx) => (
              <div
                key={idx}
                className="grid items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-12"
              >
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => {
                    const next = [...currentItems];
                    next[idx] = { ...item, label: e.target.value };
                    updateItems(next);
                  }}
                  placeholder="Label"
                  className="sm:col-span-4 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm"
                />
                <input
                  type="text"
                  value={item.urlOrRef}
                  onChange={(e) => {
                    const next = [...currentItems];
                    next[idx] = { ...item, urlOrRef: e.target.value };
                    updateItems(next);
                  }}
                  placeholder="/page/about or https://..."
                  className="sm:col-span-4 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                />
                <select
                  value={item.target}
                  onChange={(e) => {
                    const next = [...currentItems];
                    next[idx] = {
                      ...item,
                      target: e.target.value === "_blank" ? "_blank" : "_self",
                    };
                    updateItems(next);
                  }}
                  className="sm:col-span-2 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="_self">Same Tab</option>
                  <option value="_blank">New Tab</option>
                </select>
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    disabled={idx === 0}
                    className="rounded border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                    aria-label="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    disabled={idx === currentItems.length - 1}
                    className="rounded border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
                    aria-label="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateItems(currentItems.filter((_, i) => i !== idx))
                    }
                    className="rounded border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={addItem}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Plus className="h-4 w-4" />
            <span>Add Item</span>
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            <Save className="h-4 w-4" />
            <span>Save {activeLoc} Menu</span>
          </button>
        </div>
      </Form>
    </div>
  );
}
