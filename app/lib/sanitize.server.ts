export const ALLOWED_EMBED_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "vimeo.com",
  "player.vimeo.com",
  "facebook.com",
  "www.facebook.com",
  "web.facebook.com",
  "tiktok.com",
  "www.tiktok.com",
  "twitter.com",
  "platform.twitter.com",
  "x.com",
  "platform.x.com",
]);

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "blockquote",
  "pre",
  "code",
  "ul",
  "ol",
  "li",
  "a",
  "img",
  "video",
  "source",
  "iframe",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
  "figure",
  "figcaption",
  "span",
  "div",
]);

const VOID_TAGS = new Set(["br", "hr", "img", "source"]);

const DROP_CONTENT_TAGS = new Set([
  "script",
  "style",
  "svg",
  "math",
  "form",
  "button",
  "object",
  "textarea",
  "applet",
  "noscript",
  "template",
  "select",
  "option",
]);

const RAW_TEXT_DROP_TAGS = new Set(["script", "style", "textarea", "noscript"]);

const GLOBAL_ALLOWED_ATTRS = new Set(["class", "id", "title", "dir", "lang"]);

const IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-presentation";

const NAMED_ENTITIES: Record<string, string> = {
  colon: ":",
  tab: "\t",
  newline: "\n",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeHtmlEntitiesOnce(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
        return match;
      }
      return String.fromCodePoint(code);
    })
    .replace(/&#(\d+);?/g, (match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
        return match;
      }
      return String.fromCodePoint(code);
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const lower = name.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)) {
        return NAMED_ENTITIES[lower]!;
      }
      return match;
    })
    .replace(/&(colon|tab|newline)(?!\w)/gi, (_, name: string) => {
      return NAMED_ENTITIES[name.toLowerCase()]!;
    });
}

export function decodeHtmlEntities(value: string): string {
  let current = value;
  for (let i = 0; i < 3; i += 1) {
    const next = decodeHtmlEntitiesOnce(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

function escapeAttrValue(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeText(value: string): string {
  return value.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function stripAsciiControlChars(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, "");
}

function normalizeUrlForCheck(rawUrl: string): string {
  return decodeHtmlEntities(rawUrl)
    .replace(/[\u0000-\u0020\u007f]+/g, "")
    .trim();
}

export function sanitizeHrefUrl(rawUrl: string): string | null {
  const decoded = stripAsciiControlChars(decodeHtmlEntities(rawUrl)).trim();
  const compact = normalizeUrlForCheck(rawUrl);
  if (!compact) return null;

  if (compact.startsWith("#")) {
    return decoded;
  }
  if (compact.startsWith("/") && !compact.startsWith("//") && !compact.startsWith("/\\")) {
    return decoded;
  }

  const lower = compact.toLowerCase();
  if (
    lower.startsWith("http://") ||
    lower.startsWith("https://") ||
    lower.startsWith("mailto:")
  ) {
    try {
      const parsed = new URL(decoded);
      if (
        parsed.protocol === "http:" ||
        parsed.protocol === "https:" ||
        parsed.protocol === "mailto:"
      ) {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function sanitizeMenuUrl(rawUrl: string): string | null {
  const decoded = stripAsciiControlChars(decodeHtmlEntities(rawUrl)).trim();
  const compact = normalizeUrlForCheck(rawUrl);
  if (!compact) return null;

  if (compact.startsWith("#")) {
    return decoded;
  }
  if (compact.startsWith("/") && !compact.startsWith("//") && !compact.startsWith("/\\")) {
    return decoded;
  }

  const lower = compact.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const parsed = new URL(decoded);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function sanitizeImageSrc(rawUrl: string): string | null {
  const decoded = stripAsciiControlChars(decodeHtmlEntities(rawUrl)).trim();
  const compact = normalizeUrlForCheck(rawUrl);
  if (!compact) return null;

  if (compact.startsWith("/") && !compact.startsWith("//") && !compact.startsWith("/\\")) {
    return decoded;
  }

  const lower = compact.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const parsed = new URL(decoded);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function sanitizeVideoSrc(rawUrl: string): string | null {
  const decoded = stripAsciiControlChars(decodeHtmlEntities(rawUrl)).trim();
  const compact = normalizeUrlForCheck(rawUrl);
  if (!compact) return null;

  if (compact.startsWith("/media/") && !compact.includes("\\")) {
    return decoded;
  }

  const lower = compact.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const parsed = new URL(decoded);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return decoded;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function isAllowedEmbedUrl(rawUrl: string): boolean {
  const decoded = stripAsciiControlChars(decodeHtmlEntities(rawUrl)).trim();
  const compact = normalizeUrlForCheck(rawUrl);
  if (!compact) return false;
  if (!compact.toLowerCase().startsWith("https://")) return false;

  try {
    const parsed = new URL(decoded);
    return (
      parsed.protocol === "https:" &&
      ALLOWED_EMBED_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

interface ParsedAttribute {
  name: string;
  value: string | null;
}

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function isAsciiLetter(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isTagNameChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    ch === "-"
  );
}

function parseOpenTag(
  html: string,
  startIndex: number,
): { tagName: string; attrs: ParsedAttribute[]; selfClosing: boolean; endIndex: number } | null {
  const len = html.length;
  let i = startIndex + 1;
  if (i >= len || !isAsciiLetter(html[i]!)) {
    return null;
  }

  const nameStart = i;
  while (i < len && isTagNameChar(html[i]!)) {
    i += 1;
  }
  const tagName = html.slice(nameStart, i).toLowerCase();
  const attrs: ParsedAttribute[] = [];
  let selfClosing = false;

  while (i < len) {
    // Skip whitespace and stray slashes (handles `<img/onerror=...>` and `<a href="x"onclick=...>`)
    while (i < len && (isWhitespace(html[i]!) || html[i] === "/")) {
      if (html[i] === "/" && i + 1 < len && html[i + 1] === ">") {
        selfClosing = true;
      }
      i += 1;
    }

    if (i >= len) {
      return { tagName, attrs, selfClosing, endIndex: len };
    }

    if (html[i] === ">") {
      return { tagName, attrs, selfClosing, endIndex: i + 1 };
    }

    // Reset selfClosing if more attributes appear after a slash
    selfClosing = false;

    // Parse attribute name
    const attrStart = i;
    while (
      i < len &&
      !isWhitespace(html[i]!) &&
      html[i] !== "=" &&
      html[i] !== ">" &&
      html[i] !== "/"
    ) {
      i += 1;
    }
    const attrName = html.slice(attrStart, i).toLowerCase();
    if (!attrName) {
      i += 1;
      continue;
    }

    while (i < len && isWhitespace(html[i]!)) {
      i += 1;
    }

    let attrValue: string | null = null;
    if (i < len && html[i] === "=") {
      i += 1;
      while (i < len && isWhitespace(html[i]!)) {
        i += 1;
      }

      if (i < len && (html[i] === '"' || html[i] === "'")) {
        const quote = html[i]!;
        i += 1;
        const valStart = i;
        while (i < len && html[i] !== quote) {
          i += 1;
        }
        attrValue = html.slice(valStart, i);
        if (i < len && html[i] === quote) {
          i += 1;
        }
      } else {
        const valStart = i;
        while (i < len && !isWhitespace(html[i]!) && html[i] !== ">") {
          i += 1;
        }
        attrValue = html.slice(valStart, i);
      }
    }

    attrs.push({ name: attrName, value: attrValue });
  }

  return { tagName, attrs, selfClosing, endIndex: len };
}

function parseCloseTag(
  html: string,
  startIndex: number,
): { tagName: string; endIndex: number } | null {
  const len = html.length;
  let i = startIndex + 2;
  if (i >= len || !isAsciiLetter(html[i]!)) {
    return null;
  }

  const nameStart = i;
  while (i < len && isTagNameChar(html[i]!)) {
    i += 1;
  }
  const tagName = html.slice(nameStart, i).toLowerCase();
  while (i < len && html[i] !== ">") {
    i += 1;
  }
  const endIndex = i < len ? i + 1 : len;
  return { tagName, endIndex };
}

function findRawClosingTagEnd(
  html: string,
  fromIndex: number,
  tagName: string,
): number {
  const lower = html.toLowerCase();
  let pos = fromIndex;
  while (pos < html.length) {
    const idx = lower.indexOf(`</${tagName}`, pos);
    if (idx === -1) return html.length;
    const afterName = idx + 2 + tagName.length;
    const ch = lower[afterName];
    if (ch === undefined || ch === ">" || isWhitespace(ch) || ch === "/") {
      const closeGt = html.indexOf(">", afterName);
      return closeGt === -1 ? html.length : closeGt + 1;
    }
    pos = afterName;
  }
  return html.length;
}

function formatAttributes(
  tagName: string,
  attrs: ParsedAttribute[],
): { attrString: string; dropElement: boolean } {
  const out: string[] = [];
  const seen = new Set<string>();

  if (tagName === "iframe") {
    const srcAttr = attrs.find((a) => a.name === "src");
    const rawSrc = srcAttr?.value ?? "";
    if (!rawSrc || !isAllowedEmbedUrl(rawSrc)) {
      return { attrString: "", dropElement: true };
    }
    const cleanSrc = stripAsciiControlChars(decodeHtmlEntities(rawSrc)).trim();
    out.push(`src="${escapeAttrValue(cleanSrc)}"`);
    seen.add("src");

    for (const attr of attrs) {
      const name = attr.name;
      if (seen.has(name)) continue;
      if (name === "sandbox" || name === "srcdoc" || name === "style" || name.startsWith("on")) {
        continue;
      }
      if (
        name === "title" ||
        name === "width" ||
        name === "height" ||
        name === "allow" ||
        name === "frameborder" ||
        name === "loading" ||
        name === "referrerpolicy" ||
        name === "class"
      ) {
        if (attr.value !== null) {
          out.push(`${name}="${escapeAttrValue(decodeHtmlEntities(attr.value))}"`);
          seen.add(name);
        }
      } else if (name === "allowfullscreen") {
        out.push("allowfullscreen");
        seen.add(name);
      }
    }

    out.push(`sandbox="${IFRAME_SANDBOX}"`);
    return { attrString: out.length > 0 ? ` ${out.join(" ")}` : "", dropElement: false };
  }

  let linkTargetBlank = false;
  let relValue: string | null = null;

  for (const attr of attrs) {
    const name = attr.name;
    if (seen.has(name)) continue;
    if (name.startsWith("on") || name === "style" || name === "srcdoc") {
      continue;
    }

    if (GLOBAL_ALLOWED_ATTRS.has(name)) {
      if (attr.value !== null) {
        out.push(`${name}="${escapeAttrValue(decodeHtmlEntities(attr.value))}"`);
        seen.add(name);
      }
      continue;
    }

    if (tagName === "a") {
      if (name === "href" && attr.value !== null) {
        const cleanHref = sanitizeHrefUrl(attr.value);
        if (cleanHref) {
          out.push(`href="${escapeAttrValue(cleanHref)}"`);
          seen.add(name);
        }
      } else if (name === "target" && attr.value !== null) {
        const t = attr.value.trim().toLowerCase();
        if (t === "_blank" || t === "_self") {
          out.push(`target="${t}"`);
          if (t === "_blank") linkTargetBlank = true;
          seen.add(name);
        }
      } else if (name === "rel" && attr.value !== null) {
        relValue = decodeHtmlEntities(attr.value).trim();
        seen.add(name);
      }
      continue;
    }

    if (tagName === "img") {
      if (name === "src" && attr.value !== null) {
        const cleanSrc = sanitizeImageSrc(attr.value);
        if (cleanSrc) {
          out.push(`src="${escapeAttrValue(cleanSrc)}"`);
          seen.add(name);
        }
      } else if ((name === "alt" || name === "width" || name === "height") && attr.value !== null) {
        out.push(`${name}="${escapeAttrValue(decodeHtmlEntities(attr.value))}"`);
        seen.add(name);
      } else if (name === "loading" && attr.value !== null) {
        const mode = attr.value.trim().toLowerCase();
        if (mode === "lazy" || mode === "eager") {
          out.push(`loading="${mode}"`);
          seen.add(name);
        }
      }
      continue;
    }

    if (tagName === "video") {
      if (name === "src" && attr.value !== null) {
        const cleanSrc = sanitizeVideoSrc(attr.value);
        if (cleanSrc) {
          out.push(`src="${escapeAttrValue(cleanSrc)}"`);
          seen.add(name);
        }
      } else if (name === "poster" && attr.value !== null) {
        const cleanPoster = sanitizeImageSrc(attr.value);
        if (cleanPoster) {
          out.push(`poster="${escapeAttrValue(cleanPoster)}"`);
          seen.add(name);
        }
      } else if (name === "controls" || name === "playsinline") {
        out.push(name);
        seen.add(name);
      } else if ((name === "width" || name === "height") && attr.value !== null) {
        out.push(`${name}="${escapeAttrValue(decodeHtmlEntities(attr.value))}"`);
        seen.add(name);
      } else if (name === "preload" && attr.value !== null) {
        const mode = attr.value.trim().toLowerCase();
        if (mode === "none" || mode === "metadata" || mode === "auto") {
          out.push(`preload="${mode}"`);
          seen.add(name);
        }
      }
      continue;
    }

    if (tagName === "source") {
      if (name === "src" && attr.value !== null) {
        const cleanSrc = sanitizeVideoSrc(attr.value);
        if (cleanSrc) {
          out.push(`src="${escapeAttrValue(cleanSrc)}"`);
          seen.add(name);
        }
      } else if (name === "type" && attr.value !== null) {
        const mime = attr.value.trim().toLowerCase();
        if (/^video\/[a-z0-9.+-]+$/.test(mime)) {
          out.push(`type="${mime}"`);
          seen.add(name);
        }
      }
      continue;
    }

    if ((tagName === "th" || tagName === "td") && attr.value !== null) {
      if (name === "colspan" || name === "rowspan") {
        const num = Number.parseInt(attr.value, 10);
        if (Number.isFinite(num) && num > 0 && num <= 100) {
          out.push(`${name}="${num}"`);
          seen.add(name);
        }
      } else if (name === "scope") {
        const scope = attr.value.trim().toLowerCase();
        if (scope === "col" || scope === "row" || scope === "colgroup" || scope === "rowgroup") {
          out.push(`scope="${scope}"`);
          seen.add(name);
        }
      }
      continue;
    }

    if (tagName === "ol" && attr.value !== null) {
      if (name === "start") {
        const num = Number.parseInt(attr.value, 10);
        if (Number.isFinite(num)) {
          out.push(`start="${num}"`);
          seen.add(name);
        }
      } else if (name === "type") {
        const listType = attr.value.trim();
        if (/^[1aAiI]$/.test(listType)) {
          out.push(`type="${listType}"`);
          seen.add(name);
        }
      }
    }
  }

  if (tagName === "a") {
    if (linkTargetBlank) {
      const tokens = new Set((relValue ?? "").split(/\s+/).filter(Boolean));
      tokens.add("noopener");
      tokens.add("noreferrer");
      out.push(`rel="${escapeAttrValue(Array.from(tokens).join(" "))}"`);
    } else if (relValue) {
      out.push(`rel="${escapeAttrValue(relValue)}"`);
    }
  }

  return { attrString: out.length > 0 ? ` ${out.join(" ")}` : "", dropElement: false };
}

/**
 * Edge-compatible allowlist HTML sanitizer using a zero-dependency state-machine tokenizer.
 * Strips dangerous tags (`<script>`, `<style>`, `<svg>`, `<math>`, `<form>`, etc.),
 * untrusted `<iframe>` embeds, `on*` handlers, `style`, `srcdoc`, and dangerous URL schemes
 * even without whitespace separators or with entity-obfuscated schemes.
 */
export function sanitizeArticleHtml(html: string): string {
  if (!html) return "";

  const out: string[] = [];
  const dropStack: string[] = [];
  let i = 0;
  const len = html.length;

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      if (dropStack.length === 0) {
        out.push(escapeText(html.slice(i)));
      }
      break;
    }

    if (lt > i && dropStack.length === 0) {
      out.push(escapeText(html.slice(i, lt)));
    }

    // HTML comments: strip completely
    if (html.startsWith("<!--", lt)) {
      const endComment = html.indexOf("-->", lt + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }

    // Processing instructions / declarations (e.g. <!DOCTYPE>, <?xml ...?>)
    if (lt + 1 < len && (html[lt + 1] === "!" || html[lt + 1] === "?")) {
      const endDecl = html.indexOf(">", lt + 2);
      i = endDecl === -1 ? len : endDecl + 1;
      continue;
    }

    // Closing tag
    if (lt + 1 < len && html[lt + 1] === "/") {
      const closeTag = parseCloseTag(html, lt);
      if (!closeTag) {
        if (dropStack.length === 0) out.push("&lt;");
        i = lt + 1;
        continue;
      }

      i = closeTag.endIndex;
      if (dropStack.length > 0) {
        if (dropStack[dropStack.length - 1] === closeTag.tagName) {
          dropStack.pop();
        }
        continue;
      }

      if (ALLOWED_TAGS.has(closeTag.tagName) && !VOID_TAGS.has(closeTag.tagName)) {
        out.push(`</${closeTag.tagName}>`);
      }
      continue;
    }

    // Opening tag
    const openTag = parseOpenTag(html, lt);
    if (!openTag) {
      if (dropStack.length === 0) out.push("&lt;");
      i = lt + 1;
      continue;
    }

    i = openTag.endIndex;
    const { tagName, attrs, selfClosing } = openTag;

    if (dropStack.length > 0) {
      if (!selfClosing && DROP_CONTENT_TAGS.has(tagName)) {
        if (RAW_TEXT_DROP_TAGS.has(tagName)) {
          i = findRawClosingTagEnd(html, i, tagName);
        } else {
          dropStack.push(tagName);
        }
      }
      continue;
    }

    if (DROP_CONTENT_TAGS.has(tagName)) {
      if (!selfClosing) {
        if (RAW_TEXT_DROP_TAGS.has(tagName)) {
          i = findRawClosingTagEnd(html, i, tagName);
        } else {
          dropStack.push(tagName);
        }
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      // Disallowed non-container tags (e.g. <input>, <embed>, <meta>, <link>, unknown tags)
      // are stripped while preserving surrounding safe text.
      continue;
    }

    if (tagName === "iframe") {
      const { attrString, dropElement } = formatAttributes(tagName, attrs);
      if (!selfClosing) {
        i = findRawClosingTagEnd(html, i, "iframe");
      }
      if (!dropElement) {
        out.push(`<iframe${attrString}></iframe>`);
      }
      continue;
    }

    const { attrString } = formatAttributes(tagName, attrs);
    out.push(`<${tagName}${attrString}>`);
  }

  return out.join("");
}

const STRIP_BLOCK_TAGS_RE =
  /<\s*(script|style|svg|math|object|embed|applet|noscript|template|textarea|form|button)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

/**
 * Extract readable plain text from HTML for FTS5 indexing and reading-time estimation.
 */
export function extractPlainText(html: string): string {
  if (!html) return "";

  const withoutDangerous = html
    .replace(STRIP_BLOCK_TAGS_RE, " ")
    .replace(/<\s*(br|hr)\s*\/?\s*>/gi, " ")
    .replace(
      /<\/?\s*(p|div|h[1-6]|li|ul|ol|blockquote|section|article|tr|td|th|pre|header|footer|aside)\b[^>]*>/gi,
      " ",
    );

  const withoutTags = withoutDangerous.replace(/<[^>]+>/g, "");
  const decoded = decodeHtmlEntities(withoutTags);
  return decoded.replace(/\s+/g, " ").trim();
}

/**
 * Calculate estimated reading time in minutes (minimum 1 minute, ~200 WPM).
 */
export function calculateReadingTime(plainText: string): number {
  const words = plainText.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
