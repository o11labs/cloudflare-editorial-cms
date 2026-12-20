import { and, eq, like, ne } from "drizzle-orm";
import type { Database } from "~/db/client";
import { articles, categories, pages, tags } from "~/db/schema";

const ARABIC_TRANSLIT_MAP: Record<string, string> = {
  أ: "a",
  إ: "i",
  آ: "a",
  ا: "a",
  ى: "a",
  ب: "b",
  ت: "t",
  ة: "t",
  ث: "th",
  ج: "j",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "q",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  و: "w",
  ؤ: "w",
  ي: "y",
  ئ: "y",
  ء: "",
  لا: "la",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;

function transliterateToAscii(input: string): string {
  const withoutDiacritics = input.replace(ARABIC_DIACRITICS_RE, "");
  let out = "";
  for (let i = 0; i < withoutDiacritics.length; i++) {
    const ch = withoutDiacritics[i]!;
    if (ch in ARABIC_TRANSLIT_MAP) {
      out += ARABIC_TRANSLIT_MAP[ch];
    } else {
      out += ch;
    }
  }
  return out.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
}

function randomShortId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}

/**
 * Convert Arabic or Latin text into a URL-safe lowercase ASCII slug (`[a-z0-9-]`),
 * falling back to `post-<shortid>` when empty after stripping punctuation.
 */
export function slugify(input: string): string {
  const ascii = transliterateToAscii(input).toLowerCase();
  const cleaned = ascii
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  if (!cleaned) {
    return `post-${randomShortId()}`;
  }

  return cleaned.slice(0, 120).replace(/-+$/g, "") || `post-${randomShortId()}`;
}

export type SlugTarget = "articles" | "pages" | "categories" | "tags";

const SLUG_TABLES = {
  articles,
  pages,
  categories,
  tags,
} as const;

/**
 * Generate a unique slug for the target table, appending `-2`, `-3`, ... on collision.
 */
export async function generateUniqueSlug(
  db: Database,
  target: SlugTarget,
  titleOrSlug: string,
  excludeId?: number,
): Promise<string> {
  const base = slugify(titleOrSlug);
  const table = SLUG_TABLES[target];

  const whereClause =
    excludeId !== undefined
      ? and(like(table.slug, `${base}%`), ne(table.id, excludeId))
      : like(table.slug, `${base}%`);

  const existingRows = await db
    .select({ slug: table.slug })
    .from(table)
    .where(whereClause);

  const taken = new Set(existingRows.map((row) => row.slug));

  if (!taken.has(base)) {
    return base;
  }

  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}
