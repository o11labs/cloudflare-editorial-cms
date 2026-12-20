import { eq } from "drizzle-orm";
import {
  Check,
  Copy,
  Film,
  Image as ImageIcon,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  data,
  Form,
  useActionData,
  useLoaderData,
  useRevalidator,
} from "react-router";
import { getDb } from "~/db/client";
import { media, type Media } from "~/db/schema";
import { requireAuth } from "~/lib/auth.server";
import { generateImageVariants } from "~/lib/image-resize.client";
import { deleteMedia, listMedia } from "~/services/media.server";
import type { Route } from "./+types/admin.media";

export function meta() {
  return [{ title: "Media Library — Editorial Studio" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim().toLowerCase() ?? "";

  const allItems = await listMedia(db, 100, 0);
  const items = q
    ? allItems.filter(
        (item) =>
          item.filename.toLowerCase().includes(q) ||
          (item.altText ?? "").toLowerCase().includes(q) ||
          (item.caption ?? "").toLowerCase().includes(q),
      )
    : allItems;

  return { items, q, user };
}

export async function action({ request, context }: Route.ActionArgs) {
  const env = context.cloudflare.env;
  const user = await requireAuth(request, env, ["admin", "editor", "author"]);
  const db = getDb(env.DB);

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");
  const id = Number.parseInt(String(formData.get("id") ?? ""), 10);

  if (!Number.isFinite(id) || id <= 0) {
    return data({ error: "Invalid media ID." }, { status: 400 });
  }

  if (intent === "delete" || intent === "update") {
    const [existing] = await db
      .select({ id: media.id, uploadedBy: media.uploadedBy })
      .from(media)
      .where(eq(media.id, id))
      .limit(1);
    if (!existing) {
      return data({ error: "Media item not found." }, { status: 404 });
    }
    if (user.role === "author" && existing.uploadedBy !== user.id) {
      return data(
        { error: "Forbidden: you can only manage media you uploaded." },
        { status: 403 },
      );
    }
  }

  if (intent === "delete") {
    if (!env.MEDIA_BUCKET) {
      return data(
        { error: "Media storage (R2) is not configured yet." },
        { status: 503 },
      );
    }
    await deleteMedia(env.MEDIA_BUCKET, db, id);
    return { ok: true, message: "Media item deleted from R2 and D1." };
  }

  if (intent === "update") {
    const altText = String(formData.get("altText") ?? "").trim() || null;
    const caption = String(formData.get("caption") ?? "").trim() || null;
    await db
      .update(media)
      .set({ altText, caption })
      .where(eq(media.id, id));
    return { ok: true, message: "Media metadata updated." };
  }

  return data({ error: "Unknown action." }, { status: 400 });
}

function getPreviewUrl(item: Media): string {
  if (item.variantsJson) {
    try {
      const parsed = JSON.parse(item.variantsJson) as Record<
        string,
        { url?: string }
      >;
      if (parsed.thumb?.url) return parsed.thumb.url;
      if (parsed.card?.url) return parsed.card.url;
    } catch {
      // Fallback to item.url
    }
  }
  return item.url;
}

export default function AdminMediaRoute() {
  const { items, q, user } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const revalidator = useRevalidator();

  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  async function uploadFiles(files: FileList | File[]) {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      for (const file of fileArray) {
        const variants = await generateImageVariants(file);
        const formData = new FormData();
        formData.set("original", variants.original);
        if (variants.thumb) {
          formData.set("thumb", variants.thumb, "thumb.webp");
        }
        if (variants.card) {
          formData.set("card", variants.card, "card.webp");
        }
        if (variants.hero) {
          formData.set("hero", variants.hero, "hero.webp");
        }
        if (variants.width) formData.set("width", String(variants.width));
        if (variants.height) formData.set("height", String(variants.height));

        const res = await fetch("/api/admin/media/upload", {
          method: "POST",
          body: formData,
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(payload.error ?? `Upload failed (${res.status})`);
        }
      }
      setUploadSuccess(
        `Uploaded ${fileArray.length} file${fileArray.length > 1 ? "s" : ""} to R2.`,
      );
      revalidator.revalidate();
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to upload media.",
      );
    } finally {
      setUploading(false);
    }
  }

  function handleFileInput(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      void uploadFiles(e.target.files);
      e.target.value = "";
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      void uploadFiles(e.dataTransfer.files);
    }
  }

  function handleCopyUrl(item: Media) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(item.url);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-start">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            Media Library
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Upload images (auto-resized to WebP 400w/800w/1400w) and videos to
            Cloudflare R2.
          </p>
        </div>

        <Form method="get" className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search filename or alt..."
              className="rounded-lg border border-zinc-300 bg-white py-2 ps-9 pe-3 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Search
          </button>
        </Form>
      </div>

      {/* Drag & drop upload zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
          dragActive
            ? "border-teal-600 bg-teal-50"
            : "border-zinc-300 bg-white hover:border-zinc-400"
        }`}
      >
        <Upload className="h-8 w-8 text-zinc-400" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-zinc-800">
          {uploading
            ? "Generating WebP variants and uploading to R2..."
            : "Drag and drop images or videos here, or browse"}
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          Supports WebP, JPEG, PNG, GIF, MP4, WebM
        </p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700">
          <span>Choose Files</span>
          <input
            type="file"
            multiple
            accept="image/*,video/mp4,video/webm"
            onChange={handleFileInput}
            disabled={uploading}
            className="sr-only"
          />
        </label>
      </div>

      {(uploadError ||
        (actionData && "error" in actionData && actionData.error)) && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {uploadError || (actionData as { error?: string }).error}
        </div>
      )}

      {(uploadSuccess ||
        (actionData && "message" in actionData && actionData.message)) && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {uploadSuccess || (actionData as { message?: string }).message}
        </div>
      )}

      {/* Media grid */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          <ImageIcon className="mx-auto mb-2 h-8 w-8 text-zinc-300" />
          No media items found.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => {
            const isVideo = item.mimeType.startsWith("video/");
            const canManage =
              user.role !== "author" || item.uploadedBy === user.id;
            return (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm"
              >
                <div className="relative aspect-video bg-zinc-100">
                  {isVideo ? (
                    <div className="flex h-full w-full items-center justify-center text-zinc-500">
                      <Film className="h-8 w-8" />
                    </div>
                  ) : (
                    <img
                      src={getPreviewUrl(item)}
                      alt={item.altText || item.filename}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-3 p-3.5 text-start">
                  <div>
                    <div
                      className="truncate text-sm font-semibold text-zinc-900"
                      title={item.filename}
                    >
                      {item.filename}
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">
                      {item.mimeType} · {Math.round(item.sizeBytes / 1024)} KB
                      {item.width && item.height
                        ? ` · ${item.width}×${item.height}`
                        : ""}
                    </div>
                  </div>

                  {canManage && (
                    <Form method="post" className="space-y-2">
                      <input type="hidden" name="intent" value="update" />
                      <input type="hidden" name="id" value={item.id} />
                      <input
                        type="text"
                        name="altText"
                        defaultValue={item.altText ?? ""}
                        placeholder="Alt text..."
                        className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        name="caption"
                        defaultValue={item.caption ?? ""}
                        placeholder="Caption..."
                        className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="w-full rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                      >
                        Save Metadata
                      </button>
                    </Form>
                  )}

                  <div className="mt-auto flex items-center justify-between border-t border-zinc-100 pt-2">
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(item)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-teal-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>

                    {canManage && (
                      <Form method="post">
                        <input type="hidden" name="intent" value="delete" />
                        <input type="hidden" name="id" value={item.id} />
                        <button
                          type="submit"
                          aria-label={`Delete ${item.filename}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </Form>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
