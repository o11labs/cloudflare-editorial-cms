import { Check, Image as ImageIcon, Search, Upload, X } from "lucide-react";
import { useState, type ChangeEvent, type FormEvent } from "react";
import type { Media } from "~/db/schema";

interface MediaPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (media: Media) => void;
  initialMedia: Media[];
  title?: string;
}

const MAX_IMAGE_DIMENSION = 1920;
const WEBP_QUALITY = 0.84;

async function compressImageToWebp(file: File): Promise<File> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return file;
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image load failed"));
      el.src = objectUrl!;
    });

    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
    );
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", WEBP_QUALITY),
    );
    if (!blob) return file;

    if (blob.size >= file.size && scale === 1) {
      return file;
    }

    const baseName = file.name.replace(/\.[^/.]+$/, "") || "upload";
    return new File([blob], `${baseName}.webp`, { type: "image/webp" });
  } catch {
    return file;
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function MediaPickerModal({
  isOpen,
  onClose,
  onSelect,
  initialMedia,
  title = "Select or Upload Media",
}: MediaPickerModalProps) {
  const [tab, setTab] = useState<"library" | "upload">("library");
  const [items, setItems] = useState<Media[]>(initialMedia);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [optimizeWebp, setOptimizeWebp] = useState(true);
  const [altText, setAltText] = useState("");
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  if (!isOpen) return null;

  const filteredItems = items.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.filename.toLowerCase().includes(q) ||
      (item.altText ?? "").toLowerCase().includes(q)
    );
  });

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setUploadError(null);
  }

  async function handleUpload(event: FormEvent) {
    event.preventDefault();
    if (!selectedFile) {
      setUploadError("Please choose an image or video file.");
      return;
    }

    setUploading(true);
    setUploadError(null);

    try {
      const fileToUpload = optimizeWebp
        ? await compressImageToWebp(selectedFile)
        : selectedFile;
      const formData = new FormData();
      formData.set("original", fileToUpload);
      if (altText.trim()) formData.set("altText", altText.trim());
      if (caption.trim()) formData.set("caption", caption.trim());

      const response = await fetch("/api/admin/media/upload", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        media?: Media;
        error?: string;
      };

      if (!response.ok || !payload.media) {
        setUploadError(payload.error || "Upload failed. Please try again.");
        return;
      }

      const created = payload.media;
      setItems((prev) => [created, ...prev]);
      setSelectedFile(null);
      setAltText("");
      setCaption("");
      onSelect(created);
      onClose();
    } catch {
      setUploadError("Network error while uploading media.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 className="text-base font-semibold text-zinc-950">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-5 py-2.5">
          <button
            type="button"
            onClick={() => setTab("library")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "library"
                ? "bg-zinc-950 text-white"
                : "text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Media Library ({items.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("upload")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === "upload"
                ? "bg-zinc-950 text-white"
                : "text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Media</span>
          </button>
        </div>

        {tab === "library" ? (
          <div className="flex min-h-0 flex-1 flex-col p-5">
            <div className="relative mb-4">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by filename or alt text..."
                className="w-full rounded-lg border border-zinc-300 py-2 ps-9 pe-3 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            {filteredItems.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 py-12 text-center">
                <ImageIcon className="mb-2 h-8 w-8 text-zinc-400" />
                <p className="text-sm font-medium text-zinc-700">
                  No media assets found
                </p>
                <button
                  type="button"
                  onClick={() => setTab("upload")}
                  className="mt-3 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Upload First Asset
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 md:grid-cols-4">
                {filteredItems.map((item) => {
                  const isVideo = item.mimeType.startsWith("video/");
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item);
                        onClose();
                      }}
                      className="group relative flex flex-col overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 text-start transition hover:border-teal-600 hover:ring-2 hover:ring-teal-600/20"
                    >
                      <div className="aspect-video w-full overflow-hidden bg-zinc-200">
                        {isVideo ? (
                          <div className="flex h-full items-center justify-center text-xs font-medium text-zinc-600">
                            VIDEO
                          </div>
                        ) : (
                          <img
                            src={item.url}
                            alt={item.altText || item.filename}
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        )}
                      </div>
                      <div className="p-2">
                        <div className="truncate text-xs font-medium text-zinc-800">
                          {item.filename}
                        </div>
                        {item.altText && (
                          <div className="truncate text-[11px] text-zinc-500">
                            {item.altText}
                          </div>
                        )}
                      </div>
                      <span className="absolute end-2 top-2 hidden rounded-full bg-teal-600 p-1 text-white group-hover:inline-flex">
                        <Check className="h-3 w-3" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleUpload} className="space-y-4 p-5 text-start">
            {uploadError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {uploadError}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-zinc-800">
                File (WebP, JPEG, PNG, GIF, MP4, WebM)
              </label>
              <input
                type="file"
                accept="image/webp,image/jpeg,image/png,image/gif,video/mp4,video/webm"
                onChange={handleFileChange}
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm file:me-3 file:rounded-md file:border-0 file:bg-zinc-950 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
              />
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-zinc-600">
                <input
                  type="checkbox"
                  checked={optimizeWebp}
                  onChange={(e) => setOptimizeWebp(e.target.checked)}
                />
                <span>
                  Auto-optimize &amp; convert images to WebP (max 1920px)
                </span>
              </label>
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-800">
                Alt Text (Accessibility & SEO)
              </label>
              <input
                type="text"
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                placeholder="Describe the image for screen readers"
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-800">
                Caption (Optional)
              </label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Photo credit or editorial caption"
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" />
                <span>{uploading ? "Uploading..." : "Upload & Select"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
