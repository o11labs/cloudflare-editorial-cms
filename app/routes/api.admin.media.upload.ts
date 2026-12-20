import { getDb } from "~/db/client";
import { requireAuth } from "~/lib/auth.server";
import {
  ALLOWED_MEDIA_MIMES,
  uploadMediaVariants,
} from "~/services/media.server";
import type { Route } from "./+types/api.admin.media.upload";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB

function getMaxBytesForMime(mimeType: string): number {
  return mimeType.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
}

function matchesMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return (
        bytes.byteLength >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    case "image/png":
      return (
        bytes.byteLength >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case "image/gif":
      return (
        bytes.byteLength >= 6 &&
        bytes[0] === 0x47 && // G
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x38 && // 8
        (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
        bytes[5] === 0x61 // a
      );
    case "image/webp":
      return (
        bytes.byteLength >= 12 &&
        bytes[0] === 0x52 && // R
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x46 && // F
        bytes[8] === 0x57 && // W
        bytes[9] === 0x45 && // E
        bytes[10] === 0x42 && // B
        bytes[11] === 0x50 // P
      );
    case "video/mp4":
      return (
        bytes.byteLength >= 12 &&
        bytes[4] === 0x66 && // f
        bytes[5] === 0x74 && // t
        bytes[6] === 0x79 && // y
        bytes[7] === 0x70 // p
      );
    case "video/webm":
      return (
        bytes.byteLength >= 4 &&
        bytes[0] === 0x1a &&
        bytes[1] === 0x45 &&
        bytes[2] === 0xdf &&
        bytes[3] === 0xa3
      );
    default:
      return false;
  }
}

async function readOptionalBytes(
  entry: FormDataEntryValue | null,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  if (!(entry instanceof File) || entry.size === 0) {
    return undefined;
  }
  if (entry.size > maxBytes) {
    throw new Response(
      JSON.stringify({
        error: `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`,
      }),
      {
        status: 413,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
  return new Uint8Array(await entry.arrayBuffer());
}

function parseOptionalInt(entry: FormDataEntryValue | null): number | undefined {
  if (typeof entry !== "string" || entry.trim() === "") {
    return undefined;
  }
  const parsed = Number.parseInt(entry, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseOptionalText(entry: FormDataEntryValue | null): string | undefined {
  if (typeof entry !== "string") {
    return undefined;
  }
  const trimmed = entry.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const env = context.cloudflare.env;
  let user;
  try {
    user = await requireAuth(request, env, ["admin", "editor", "author"]);
  } catch (err) {
    if (err instanceof Response) {
      return err;
    }
    throw err;
  }

  const formData = await request.formData();
  const originalEntry = formData.get("original");
  if (!(originalEntry instanceof File) || originalEntry.size === 0) {
    return Response.json(
      { error: "original file is required" },
      { status: 400 },
    );
  }

  const mimeType = originalEntry.type || "application/octet-stream";
  if (!(ALLOWED_MEDIA_MIMES as readonly string[]).includes(mimeType)) {
    return Response.json(
      { error: `Unsupported media type: ${mimeType}` },
      { status: 400 },
    );
  }

  const maxBytes = getMaxBytesForMime(mimeType);
  if (originalEntry.size > maxBytes) {
    return Response.json(
      {
        error: `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`,
      },
      { status: 413 },
    );
  }

  let original: Uint8Array | undefined;
  let thumb: Uint8Array | undefined;
  let card: Uint8Array | undefined;
  let hero: Uint8Array | undefined;
  try {
    [original, thumb, card, hero] = await Promise.all([
      readOptionalBytes(originalEntry, maxBytes),
      readOptionalBytes(formData.get("thumb"), MAX_IMAGE_BYTES),
      readOptionalBytes(formData.get("card"), MAX_IMAGE_BYTES),
      readOptionalBytes(formData.get("hero"), MAX_IMAGE_BYTES),
    ]);
  } catch (err) {
    if (err instanceof Response) {
      return err;
    }
    throw err;
  }

  if (!original || original.byteLength === 0) {
    return Response.json(
      { error: "original file is required" },
      { status: 400 },
    );
  }

  if (!matchesMagicBytes(original, mimeType)) {
    return Response.json(
      { error: `File signature does not match declared media type: ${mimeType}` },
      { status: 400 },
    );
  }

  if (!env.MEDIA_BUCKET) {
    return Response.json(
      { error: "Media storage (R2) is not configured yet." },
      { status: 503 },
    );
  }

  const created = await uploadMediaVariants(
    env.MEDIA_BUCKET,
    getDb(env.DB),
    {
      filename: originalEntry.name || "upload",
      mimeType,
      variants: { original, thumb, card, hero },
      width: parseOptionalInt(formData.get("width")),
      height: parseOptionalInt(formData.get("height")),
      altText: parseOptionalText(formData.get("altText")),
      caption: parseOptionalText(formData.get("caption")),
    },
    user.id,
  );

  return Response.json({ media: created }, { status: 201 });
}
