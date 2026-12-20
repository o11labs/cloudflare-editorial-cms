import { getDb } from "~/db/client";
import { loadPublicShellData } from "~/lib/public-data.server";
import { getArticleBySlug } from "~/services/articles.server";
import type { Route } from "./+types/og.$slug";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapTitle(title: string, maxCharsPerLine = 34, maxLines = 3): string[] {
  const words = title.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        break;
      }
    } else {
      current = candidate;
    }
  }

  const consumedWords = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(consumedWords).join(" ");
  if (remaining) {
    lines.push(
      remaining.length > maxCharsPerLine + 4
        ? `${remaining.slice(0, maxCharsPerLine + 1).trim()}…`
        : remaining,
    );
  } else if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const rawSlug = (params.slug ?? "").replace(/\.svg$/i, "");
  const db = getDb(context.cloudflare.env.DB);
  const [article, shell] = await Promise.all([
    getArticleBySlug(db, rawSlug, false),
    loadPublicShellData(db),
  ]);

  if (!article) {
    return new Response("Not Found", { status: 404 });
  }

  const siteTitle = escapeXml(shell.settings.siteInfo.title);
  const category = escapeXml(article.primaryCategory?.name ?? "Editorial");
  const catColor = /^#[0-9a-fA-F]{3,8}$/.test(article.primaryCategory?.color ?? "")
    ? article.primaryCategory!.color!
    : "#c59b27";
  const author = escapeXml(article.author?.name ?? "Editorial Desk");
  const lines = wrapTitle(article.title).map(escapeXml);
  const isArabic = /[\u0600-\u06FF]/.test(article.title);
  const textAnchor = isArabic ? "end" : "start";
  const textX = isArabic ? 1120 : 80;
  const readTime = isArabic
    ? `${article.readingTimeMin} د قراءة`
    : `${article.readingTimeMin} min read`;

  const tspanLines = lines
    .map(
      (line, idx) =>
        `<tspan x="${textX}" dy="${idx === 0 ? 0 : 72}">${line}</tspan>`,
    )
    .join("");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0b0e14"/>
      <stop offset="100%" stop-color="#152033"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="0" y="0" width="1200" height="8" fill="#c59b27"/>
  <rect x="44" y="44" width="1112" height="542" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
  <rect x="${isArabic ? 980 : 80}" y="96" width="140" height="36" rx="3" fill="${catColor}"/>
  <text x="${isArabic ? 1050 : 150}" y="120" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="700" text-anchor="middle">${category}</text>
  <text x="${textX}" y="235" fill="#ffffff" font-family="Georgia, serif" font-size="56" font-weight="700" text-anchor="${textAnchor}">${tspanLines}</text>
  <line x1="80" y1="500" x2="1120" y2="500" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>
  <text x="80" y="546" fill="#c59b27" font-family="Georgia, serif" font-size="28" font-weight="700">${siteTitle}</text>
  <text x="1120" y="546" fill="#cbd5e1" font-family="system-ui, -apple-system, sans-serif" font-size="20" text-anchor="end">${author} · ${escapeXml(readTime)}</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
