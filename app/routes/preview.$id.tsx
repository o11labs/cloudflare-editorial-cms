import { Eye, Lock } from "lucide-react";
import { useLoaderData } from "react-router";
import { ArticleView } from "~/components/theme/ArticleView";
import { MagazineShell } from "~/components/theme/MagazineShell";
import { getDb } from "~/db/client";
import {
  resolvePreviewSecret,
  verifyPreviewToken,
} from "~/lib/preview-token.server";
import { loadPublicShellData } from "~/lib/public-data.server";
import { getArticleById } from "~/services/articles.server";
import type { Route } from "./+types/preview.$id";

export function headers() {
  return {
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "no-store",
  };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) {
    return [
      { title: "Preview Unavailable" },
      { name: "robots", content: "noindex, nofollow" },
    ];
  }
  return [
    { title: `[Preview] ${data.article.title} | ${data.shell.settings.siteInfo.title}` },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const id = Number.parseInt(params.id ?? "", 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Response("Invalid article ID", { status: 400 });
  }

  const env = context.cloudflare.env;
  const token = new URL(request.url).searchParams.get("token");
  const secret = await resolvePreviewSecret(env);
  const valid = await verifyPreviewToken(token, id, secret);
  if (!valid) {
    throw new Response("Invalid or expired preview link", { status: 403 });
  }

  const db = getDb(env.DB);
  const [article, shell] = await Promise.all([
    getArticleById(db, id),
    loadPublicShellData(db, request),
  ]);

  if (!article) {
    throw new Response("Article not found", { status: 404 });
  }

  return { article, shell };
}

export default function DraftPreviewRoute() {
  const { article, shell } = useLoaderData<typeof loader>();
  const isArabic = shell.settings.siteInfo.locale.startsWith("ar");

  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath={`/preview/${article.id}`}
    >
      <div className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-amber-950">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs font-semibold">
          <div className="inline-flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isArabic
                ? "معاينة خاصة لمسودة المقال — غير مفهرسة في محركات البحث"
                : "Confidential Draft Preview — Not indexed by search engines"}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/70 px-2.5 py-0.5 capitalize">
            <Eye className="h-3 w-3" aria-hidden="true" />
            {article.status}
          </span>
        </div>
      </div>

      <ArticleView
        article={article}
        related={[]}
        settings={shell.settings}
        isPreview={true}
      />
    </MagazineShell>
  );
}
