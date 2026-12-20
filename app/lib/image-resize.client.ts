export interface ImageVariantsResult {
  thumb?: Blob;
  card?: Blob;
  hero?: Blob;
  original: File;
  width?: number;
  height?: number;
}

const VARIANT_WIDTHS = {
  thumb: 400,
  card: 800,
  hero: 1400,
} as const;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to decode image"));
    };
    img.src = objectUrl;
  });
}

function renderVariantBlob(
  img: HTMLImageElement,
  naturalWidth: number,
  naturalHeight: number,
  targetWidth: number,
): Promise<Blob | undefined> {
  return new Promise((resolve) => {
    const width = Math.min(targetWidth, naturalWidth);
    const scale = width / naturalWidth;
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(undefined);
      return;
    }

    ctx.drawImage(img, 0, 0, width, height);
    canvas.toBlob(
      (blob) => resolve(blob ?? undefined),
      "image/webp",
      0.85,
    );
  });
}

/**
 * Generate responsive WebP variants (`thumb` 400w, `card` 800w, `hero` 1400w)
 * in the browser via `<canvas>`. Video and non-image files pass through as `original`.
 */
export async function generateImageVariants(
  file: File,
): Promise<ImageVariantsResult> {
  if (!file.type.startsWith("image/")) {
    return { original: file };
  }

  const img = await loadImageElement(file);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  if (!width || !height) {
    return { original: file };
  }

  const [thumb, card, hero] = await Promise.all([
    renderVariantBlob(img, width, height, VARIANT_WIDTHS.thumb),
    renderVariantBlob(img, width, height, VARIANT_WIDTHS.card),
    renderVariantBlob(img, width, height, VARIANT_WIDTHS.hero),
  ]);

  return {
    thumb,
    card,
    hero,
    original: file,
    width,
    height,
  };
}
