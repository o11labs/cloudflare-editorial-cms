import { eq } from "drizzle-orm";
import { ArrowLeft, Columns2, Eye, PenLine, Save, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  data,
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  useSearchParams,
} from "react-router";
import { RichEditor } from "~/components/admin/RichEditor";
import { SeoPreviewCard } from "~/components/admin/SeoPreviewCard";
import { PageView } from "~/components/theme/PageView";
import { normalizeSiteSettings } from "~/components/theme/ThemeTokens";
import { getDb } from "~/db/client";
import {
  pages,
  pageStatuses,
  pageTemplates,
  type Page,
  type PageStatus,
  type PageTemplate,
} from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { purgeContentCache } from "~/lib/cache.server";
import { listMedia } from "~/services/media.server";
import {
  deletePage,
  getSiteSettings,
  upsertPage,
} from "~/services/taxonomy.server";
import type { Route } from "./+types/admin.pages.$id";

export function meta({ data: loaderData }: Route.MetaArgs) {
  const title = loaderData?.page?.title || "New Page";
  return [{ title: `${title} — Editorial Studio` }];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const rawId = params.id ?? "new";
  const isNew = rawId === "new";
  let page: Page | null = null;

  if (!isNew) {
    const id = Number.parseInt(rawId, 10);
    if (!Number.isFinite(id) || id <= 0) {
      throw new Response("Invalid page ID", { status: 400 });
    }
    const [found] = await db
      .select()
      .from(pages)
      .where(eq(pages.id, id))
      .limit(1);
    if (!found) {
      throw new Response("Page not found", { status: 404 });
    }
    page = found;
  }

  const [mediaItems, rawSettings] = await Promise.all([
    listMedia(db, 60, 0),
    getSiteSettings(db),
  ]);

  return {
    isNew,
    page,
    mediaItems,
    settings: normalizeSiteSettings(rawSettings),
    user,
  };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  await requireAuth(request, env, ["admin", "editor"]);
  const db = getDb(env.DB);

  const rawId = params.id ?? "new";
  const isNew = rawId === "new";
  const existingId = isNew ? undefined : Number.parseInt(rawId, 10);

  if (!isNew && (!existingId || !Number.isFinite(existingId))) {
    throw new Response("Invalid page ID", { status: 400 });
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "save");

  if (intent === "delete" && existingId) {
    const [existing] = await db
      .select()
      .from(pages)
      .where(eq(pages.id, existingId))
      .limit(1);
    await deletePage(db, existingId);
    await purgeContentCache(env.CACHE_KV, {
      pageSlugs: existing ? [existing.slug] : [],
    });
    return redirect("/admin/pages");
  }

  const title = String(formData.get("title") ?? "").trim();
  if (!title) {
    return data({ error: "Page title is required." }, { status: 400 });
  }

  const slug = String(formData.get("slug") ?? "").trim();
  const rawTemplate = String(formData.get("template") ?? "default");
  const template: PageTemplate = (
    pageTemplates as readonly string[]
  ).includes(rawTemplate)
    ? (rawTemplate as PageTemplate)
    : "default";

  const rawStatus = String(formData.get("status") ?? "draft");
  const status: PageStatus = (pageStatuses as readonly string[]).includes(
    rawStatus,
  )
    ? (rawStatus as PageStatus)
    : "draft";

  const contentJson = String(
    formData.get("contentJson") ?? JSON.stringify({ type: "doc", content: [] }),
  );
  const contentHtml = String(formData.get("contentHtml") ?? "<p></p>");
  const seoTitle = String(formData.get("seoTitle") ?? "").trim() || null;
  const seoDescription =
    String(formData.get("seoDescription") ?? "").trim() || null;

  const saved = await upsertPage(db, {
    id: existingId,
    title,
    slug: slug || undefined,
    template,
    contentJson,
    contentHtml,
    status,
    seoTitle,
    seoDescription,
  });

  await purgeContentCache(env.CACHE_KV, { pageSlugs: [saved.slug] });

  if (isNew) {
    return redirect(`/admin/pages/${saved.id}?saved=1`);
  }

  return { ok: true, page: saved };
}

export default function AdminPageEditorRoute() {
  const { isNew, page, mediaItems, settings } =
    useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const [searchParams] = useSearchParams();
  const isSubmitting = navigation.state === "submitting";

  const [viewMode, setViewMode] = useState<"edit" | "split" | "preview">(
    "edit",
  );
  const [title, setTitle] = useState(page?.title ?? "");
  const [slug, setSlug] = useState(page?.slug ?? "");
  const [template, setTemplate] = useState<PageTemplate>(
    page?.template ?? "default",
  );
  const [status, setStatus] = useState<PageStatus>(page?.status ?? "draft");
  const [contentJson, setContentJson] = useState(
    page?.contentJson ?? JSON.stringify({ type: "doc", content: [] }),
  );
  const [contentHtml, setContentHtml] = useState(
    page?.contentHtml ?? "<p></p>",
  );
  const [seoTitle, setSeoTitle] = useState(page?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(
    page?.seoDescription ?? "",
  );

  const previewPage: Page = useMemo(
    () => ({
      id: page?.id ?? 0,
      title: title || "Untitled Page",
      slug: slug || "untitled-page",
      template,
      contentJson,
      contentHtml,
      status,
      seoTitle: seoTitle || null,
      seoDescription: seoDescription || null,
      externalId: page?.externalId ?? null,
      createdAt: page?.createdAt ?? new Date(),
      updatedAt: new Date(),
    }),
    [page, title, slug, template, contentJson, contentHtml, status, seoTitle, seoDescription],
  );

  const savedBanner =
    searchParams.get("saved") === "1" ||
    (actionData && "ok" in actionData && actionData.ok);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/pages"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Pages</span>
          </Link>
          <h1 className="text-xl font-bold text-zinc-950">
            {isNew ? "New Page" : `Edit: ${page?.title}`}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                viewMode === "edit"
                  ? "bg-zinc-950 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("split")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                viewMode === "split"
                  ? "bg-zinc-950 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("preview")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                viewMode === "preview"
                  ? "bg-zinc-950 text-white"
                  : "text-zinc-600 hover:text-zinc-950"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Preview</span>
            </button>
          </div>
        </div>
      </div>

      {actionData && "error" in actionData && actionData.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {actionData.error}
        </div>
      )}

      {savedBanner && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          Page saved and edge cache purged.
        </div>
      )}

      <div
        className={
          viewMode === "split" ? "grid gap-6 lg:grid-cols-2" : "space-y-6"
        }
      >
        {viewMode !== "preview" && (
          <div className="space-y-4">
          <Form method="post" className="space-y-6">
            <input type="hidden" name="contentJson" value={contentJson} />
            <input type="hidden" name="contentHtml" value={contentHtml} />

            <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    Page Title
                  </label>
                  <input
                    type="text"
                    name="title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="About Our Newsroom"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    Slug
                  </label>
                  <input
                    type="text"
                    name="slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="about-us"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    Template
                  </label>
                  <select
                    name="template"
                    value={template}
                    onChange={(e) =>
                      setTemplate(e.target.value as PageTemplate)
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    {pageTemplates.map((tpl) => (
                      <option key={tpl} value={tpl}>
                        {tpl.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    Status
                  </label>
                  <select
                    name="status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PageStatus)}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  >
                    {pageStatuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                  Page Content
                </label>
                <RichEditor
                  initialJson={contentJson}
                  initialHtml={contentHtml}
                  mediaItems={mediaItems}
                  onChange={({ json, html }) => {
                    setContentJson(json);
                    setContentHtml(html);
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-semibold text-zinc-900">SEO Meta</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    SEO Title
                  </label>
                  <input
                    type="text"
                    name="seoTitle"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-zinc-600 uppercase">
                    SEO Description
                  </label>
                  <input
                    type="text"
                    name="seoDescription"
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <SeoPreviewCard
                title={seoTitle || title}
                description={seoDescription}
                slug={slug || "page-slug"}
                siteTitle={settings.siteInfo.title}
                basePath="/page/"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="submit"
                name="intent"
                value="save"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>{isSubmitting ? "Saving..." : "Save Page"}</span>
              </button>
            </div>
          </Form>
        {!isNew && (
          <Form method="post" className="flex justify-start">
            <button
              type="submit"
              name="intent"
              value="delete"
              onClick={(e) => {
                if (!confirm("Delete this page?")) e.preventDefault();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Page</span>
            </button>
          </Form>
        )}
        </div>
        )}

        {viewMode !== "edit" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
            <div className="mb-3 border-b border-zinc-100 pb-2 text-xs font-semibold tracking-wider text-zinc-500 uppercase">
              Live 1:1 Page Preview
            </div>
            <PageView page={previewPage} settings={settings} isPreview={true} />
          </div>
        )}
      </div>
    </div>
  );
}
