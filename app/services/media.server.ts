import { desc, eq } from "drizzle-orm";
import type { Database } from "~/db/client";
import { media, type Media } from "~/db/schema";

export const ALLOWED_MEDIA_MIMES = [
  "image/webp",
  "image/jpeg",
  "image/png",
  "image/gif",
  "video/mp4",
  "video/webm",
] as const;

export type AllowedMediaMime = (typeof ALLOWED_MEDIA_MIMES)[number];

const MIME_EXTENSION_MAP: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

export interface MediaVariantInput {
  thumb?: Uint8Array;
  card?: Uint8Array;
  hero?: Uint8Array;
  original: Uint8Array;
}

export interface UploadMediaVariantsInput {
  filename: string;
  mimeType: string;
  variants: MediaVariantInput;
  width?: number;
  height?: number;
  altText?: string;
  caption?: string;
}

export interface StoredMediaVariant {
  key: string;
  url: string;
}

const VARIANT_NAMES = ["original", "thumb", "card", "hero"] as const;

function resolveExtension(filename: string, mimeType: string): string {
  const fromMime = MIME_EXTENSION_MAP[mimeType];
  if (fromMime) {
    return fromMime;
  }
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx !== -1 && dotIdx < filename.length - 1) {
    const ext = filename
      .slice(dotIdx + 1)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    if (ext) {
      return ext;
    }
  }
  return "bin";
}

function sanitizeBaseName(filename: string): string {
  const dotIdx = filename.lastIndexOf(".");
  const rawBase = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  const cleaned = rawBase
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || "media";
}

/**
 * Upload original and optional responsive variants (`thumb`, `card`, `hero`) to R2
 * and persist the media metadata row in D1.
 */
export async function uploadMediaVariants(
  bucket: R2Bucket,
  db: Database,
  input: UploadMediaVariantsInput,
  userId: number,
): Promise<Media> {
  if (!(ALLOWED_MEDIA_MIMES as readonly string[]).includes(input.mimeType)) {
    throw new Error(`Unsupported media type: ${input.mimeType}`);
  }

  if (!input.variants.original || input.variants.original.byteLength === 0) {
    throw new Error("Original media payload is required");
  }

  const ext = resolveExtension(input.filename, input.mimeType);
  const baseName = sanitizeBaseName(input.filename);
  const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const variantsMap: Partial<
    Record<(typeof VARIANT_NAMES)[number], StoredMediaVariant>
  > = {};

  const putPromises: Promise<unknown>[] = [];

  for (const variantName of VARIANT_NAMES) {
    const bytes = input.variants[variantName];
    if (!bytes || bytes.byteLength === 0) {
      continue;
    }
    const key = `${uniqueId}-${baseName}-${variantName}.${ext}`;
    variantsMap[variantName] = {
      key,
      url: `/media/${key}`,
    };
    putPromises.push(
      bucket.put(key, bytes, {
        httpMetadata: { contentType: input.mimeType },
      }),
    );
  }

  await Promise.all(putPromises);

  const originalVariant = variantsMap.original!;
  const [created] = await db
    .insert(media)
    .values({
      r2Key: originalVariant.key,
      variantsJson: JSON.stringify(variantsMap),
      url: originalVariant.url,
      filename: input.filename,
      mimeType: input.mimeType,
      sizeBytes: input.variants.original.byteLength,
      width: input.width ?? null,
      height: input.height ?? null,
      altText: input.altText ?? null,
      caption: input.caption ?? null,
      uploadedBy: userId,
    })
    .returning();

  return created!;
}

/**
 * List uploaded media items ordered newest-first.
 */
export async function listMedia(
  db: Database,
  limit = 50,
  offset = 0,
): Promise<Media[]> {
  return db
    .select()
    .from(media)
    .orderBy(desc(media.createdAt), desc(media.id))
    .limit(limit)
    .offset(offset);
}

/**
 * Delete a media item's R2 variant objects and its D1 row.
 */
export async function deleteMedia(
  bucket: R2Bucket,
  db: Database,
  mediaId: number,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(media)
    .where(eq(media.id, mediaId))
    .limit(1);

  if (!existing) {
    return;
  }

  const keysToDelete = new Set<string>([existing.r2Key]);
  if (existing.variantsJson) {
    try {
      const parsed = JSON.parse(existing.variantsJson) as Record<
        string,
        string | { key?: string }
      >;
      for (const value of Object.values(parsed)) {
        if (typeof value === "string" && value) {
          keysToDelete.add(value);
        } else if (value && typeof value === "object" && value.key) {
          keysToDelete.add(value.key);
        }
      }
    } catch {
      // Ignore malformed variantsJson and delete primary r2Key.
    }
  }

  if (keysToDelete.size > 0) {
    await bucket.delete(Array.from(keysToDelete));
  }

  await db.delete(media).where(eq(media.id, mediaId));
}
