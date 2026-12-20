interface SeoPreviewCardProps {
  title: string;
  description: string;
  slug: string;
  siteTitle?: string;
  basePath?: string;
}

export function SeoPreviewCard({
  title,
  description,
  slug,
  siteTitle = "Editorial CMS",
  basePath = "/article/",
}: SeoPreviewCardProps) {
  const displayTitle = (title || "Untitled Article").slice(0, 65);
  const displayDescription = (
    description || "Add a meta description or excerpt to preview how this story appears in search results."
  ).slice(0, 160);
  const displaySlug = slug || "article-slug";

  const titleLen = title.length;
  const descLen = description.length;

  return (
    <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-start">
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
        <span>Google SERP Preview</span>
        <span>
          {titleLen}/60 · {descLen}/160
        </span>
      </div>
      <div className="rounded-md border border-zinc-200 bg-white p-3">
        <div className="truncate text-xs text-zinc-600">
          {siteTitle} › {basePath.replace(/^\//, "")}
          {displaySlug}
        </div>
        <div className="mt-1 line-clamp-1 text-base font-medium text-blue-700">
          {displayTitle}
        </div>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-600">
          {displayDescription}
        </p>
      </div>
    </div>
  );
}
