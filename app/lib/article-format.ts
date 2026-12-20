export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function slugifyHeading(text: string, index: number): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
  return ascii ? `section-${ascii}-${index}` : `section-${index}`;
}

export function extractHeadingsFromHtml(html: string): {
  htmlWithIds: string;
  headings: TocHeading[];
} {
  const headings: TocHeading[] = [];
  let index = 0;

  const htmlWithIds = html.replace(
    /<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi,
    (fullMatch, levelRaw: string, attrs: string, innerHtml: string) => {
      const level = levelRaw === "3" ? 3 : 2;
      const text = stripTags(innerHtml);
      if (!text) return fullMatch;

      index += 1;
      const existingIdMatch = attrs.match(/\bid=["']([^"']+)["']/i);
      const id = existingIdMatch?.[1] ?? slugifyHeading(text, index);
      headings.push({ id, text, level });

      if (existingIdMatch) {
        return fullMatch;
      }
      return `<h${level}${attrs} id="${id}">${innerHtml}</h${level}>`;
    },
  );

  return { htmlWithIds, headings };
}

export function resolveVideoEmbed(
  rawUrl: string | null | undefined,
): { kind: "iframe" | "video"; src: string } | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (
    trimmed.startsWith("/media/") &&
    !trimmed.includes("\\") &&
    /\.(mp4|webm|ogg)(\?|$)/i.test(trimmed)
  ) {
    return { kind: "video", src: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();

    if (
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube-nocookie.com")
    ) {
      const videoId = parsed.searchParams.get("v");
      if (videoId) {
        return {
          kind: "iframe",
          src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`,
        };
      }
      if (parsed.pathname.startsWith("/embed/")) {
        return {
          kind: "iframe",
          src: `https://${host}${parsed.pathname}${parsed.search}`,
        };
      }
    }

    if (host === "youtu.be") {
      const videoId = parsed.pathname.replace(/^\/+/, "");
      if (videoId) {
        return {
          kind: "iframe",
          src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`,
        };
      }
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const segments = parsed.pathname.replace(/^\/+/, "").split("/");
      const videoId =
        host === "player.vimeo.com" && segments[0] === "video"
          ? segments[1]
          : segments[0];
      if (videoId && /^\d+$/.test(videoId)) {
        return {
          kind: "iframe",
          src: `https://player.vimeo.com/video/${encodeURIComponent(videoId)}`,
        };
      }
    }

    if (/\.(mp4|webm|ogg)$/i.test(parsed.pathname)) {
      return { kind: "video", src: parsed.href };
    }
  } catch {
    return null;
  }

  return null;
}
