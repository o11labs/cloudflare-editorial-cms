import { redirect, useLoaderData } from "react-router";
import { getDb } from "~/db/client";
import { CACHE_KEYS, withEdgeCache } from "~/lib/cache.server";
import { applyLocaleOverride, filterArticlesByEdition } from "~/lib/i18n";
import {
  findRedirectForPath,
  loadPublicShellData,
} from "~/lib/public-data.server";
import { readArticleDisplayMeta } from "~/lib/post-formats";
import { getArticleBySlug, listArticles } from "~/services/articles.server";
import { listArticleComments } from "~/services/comments.server";
import { readLiveBlog } from "~/routes/api.live-updates";
import { ArticleView } from "~/components/theme/ArticleView";
import { MagazineShell } from "~/components/theme/MagazineShell";
import type { Route } from "./+types/article.$slug";

export function meta({ data }: Route.MetaArgs) {
  if (!data) {
    return [{ title: "Article Not Found" }];
  }
  const { article, shell } = data;
  const title = article.seoTitle || article.title;
  const description =
    article.seoDescription || article.excerpt || shell.settings.siteInfo.tagline;
  const image = article.coverMedia?.url ?? `${data.origin}/og/${article.slug}.svg`;

  return [
    { title: `${title} | ${shell.settings.siteInfo.title}` },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    { property: "og:image", content: image },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image },
  ];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug ?? "";
  const db = getDb(context.cloudflare.env.DB);
  const kv = context.cloudflare.env.CACHE_KV;
  const origin = new URL(request.url).origin;

  const cached = await withEdgeCache(
    kv,
    CACHE_KEYS.article(slug),
    120,
    async () => {
      const article = await getArticleBySlug(db, slug, false);
      if (!article) return null;

      const [shell, relatedRes] = await Promise.all([
        loadPublicShellData(db),
        article.primaryCategory
          ? listArticles(db, {
              status: "published",
              categorySlug: article.primaryCategory.slug,
              limit: 8,
            })
          : listArticles(db, { status: "published", limit: 8 }),
      ]);

      const related = relatedRes.items
        .filter((item) => item.id !== article.id)
        .slice(0, 6);

      return { article, related, shell };
    },
  );

  if (!cached) {
    const redirectRow =
      (await findRedirectForPath(db, `/article/${slug}`)) ??
      (await findRedirectForPath(db, slug));
    if (redirectRow) {
      throw redirect(redirectRow.toPath, redirectRow.statusCode || 301);
    }
    throw new Response("Article not found", { status: 404 });
  }

  const [commentsData, liveBlog, displayMeta] = await Promise.all([
    listArticleComments(
      db,
      context.cloudflare.env.DB,
      cached.article.id,
    ),
    readLiveBlog(kv, cached.article.id),
    readArticleDisplayMeta(kv, cached.article.id),
  ]);

  const activeSettings = applyLocaleOverride(cached.shell.settings, request);
  const editionRelated = filterArticlesByEdition(
    cached.related,
    activeSettings.siteInfo.locale,
  ).slice(0, 3);

  return {
    ...cached,
    related: editionRelated,
    shell: {
      ...cached.shell,
      settings: activeSettings,
    },
    commentsData,
    liveBlog,
    displayMeta,
    origin,
  };
}

export default function ArticleRoute() {
  const { article, related, shell, commentsData, liveBlog, displayMeta, origin } =
    useLoaderData<typeof loader>();
  const articleUrl = `${origin}/article/${article.slug}`;
  const publishedIso = article.publishedAt
    ? new Date(article.publishedAt).toISOString()
    : new Date(article.createdAt).toISOString();
  const modifiedIso = new Date(article.updatedAt).toISOString();

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      additionalType: "https://schema.org/NewsArticle",
      headline: article.title,
      description: article.seoDescription || article.excerpt || "",
      inLanguage: /[\u0600-\u06FF]/.test(article.title) ? "ar" : "en",
      isAccessibleForFree: true,
      ...(article.primaryCategory
        ? { articleSection: article.primaryCategory.name }
        : {}),
      datePublished: publishedIso,
      dateModified: modifiedIso,
      mainEntityOfPage: articleUrl,
      ...(article.coverMedia?.url ? { image: [article.coverMedia.url] } : {}),
      author: article.author
        ? {
            "@type": "Person",
            name: article.author.name,
            url: `${origin}/author/${article.author.slug}`,
          }
        : undefined,
      publisher: {
        "@type": "NewsMediaOrganization",
        name: shell.settings.siteInfo.title,
        url: origin,
        ...(shell.settings.siteInfo.logoUrl
          ? {
              logo: {
                "@type": "ImageObject",
                url: `${origin}${shell.settings.siteInfo.logoUrl}`,
              },
            }
          : {}),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: origin },
        ...(article.primaryCategory
          ? [
              {
                "@type": "ListItem",
                position: 2,
                name: article.primaryCategory.name,
                item: `${origin}/category/${article.primaryCategory.slug}`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: article.title,
                item: articleUrl,
              },
            ]
          : [
              {
                "@type": "ListItem",
                position: 2,
                name: article.title,
                item: articleUrl,
              },
            ]),
      ],
    },
  ];

  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/article/${article.slug}`}
      activeCategorySlug={article.primaryCategory?.slug}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <ArticleView
        article={article}
        related={related}
        settings={shell.settings}
        comments={commentsData}
        liveBlog={liveBlog}
        displayMeta={displayMeta}
      />
    </MagazineShell>
  );
}
