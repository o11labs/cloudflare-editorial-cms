import { Bookmark, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLoaderData } from "react-router";
import { ArticleCard } from "~/components/theme/HomepageRenderer";
import { MagazineShell } from "~/components/theme/MagazineShell";
import { getDb } from "~/db/client";
import { loadPublicShellData } from "~/lib/public-data.server";
import type { ArticleSummary } from "~/services/articles.server";
import type { Route } from "./+types/saved";

export function meta({ data }: Route.MetaArgs) {
  const title = data?.shell.settings.siteInfo.title ?? "Editorial CMS";
  return [{ title: `Saved Stories | ${title}` }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const db = getDb(context.cloudflare.env.DB);
  const shell = await loadPublicShellData(db, request);
  return { shell };
}

export default function SavedStoriesRoute() {
  const { shell } = useLoaderData<typeof loader>();
  const locale = shell.settings.siteInfo.locale;
  const isArabic = locale.startsWith("ar");
  const [items, setItems] = useState<ArticleSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const raw = window.localStorage.getItem("cms_bookmarks");
        const ids: number[] = raw ? (JSON.parse(raw) as number[]) : [];
        if (ids.length === 0) {
          if (active) {
            setItems([]);
            setLoading(false);
          }
          return;
        }
        const res = await fetch(`/api/articles/by-ids?ids=${ids.join(",")}`);
        if (res.ok) {
          const data = (await res.json()) as { items?: ArticleSummary[] };
          if (active) setItems(data.items ?? []);
        }
      } catch {
        // Ignore storage / fetch errors.
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  function removeBookmark(id: number) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    try {
      const raw = window.localStorage.getItem("cms_bookmarks");
      const ids: number[] = raw ? (JSON.parse(raw) as number[]) : [];
      window.localStorage.setItem(
        "cms_bookmarks",
        JSON.stringify(ids.filter((x) => x !== id)),
      );
    } catch {
      // Ignore storage errors.
    }
  }

  return (
    <MagazineShell
      settings={shell.settings}
      categories={shell.categories}
      headerMenu={shell.headerMenu}
      footerMenu={shell.footerMenu}
      socialMenu={shell.socialMenu}
      currentPath="/saved"
    >
      <section className="mx-auto max-w-7xl px-4 py-10">
        <header className="mb-8 rounded-[var(--cms-radius)] border border-[var(--cms-border)] border-t-4 border-t-[var(--cms-primary)] bg-[var(--cms-surface)] p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--cms-primary)]">
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            <span>{isArabic ? "قائمة القراءة" : "Reading List"}</span>
          </div>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">
            {isArabic ? "المقالات المحفوظة" : "Saved Stories"}
          </h1>
          <p className="mt-2 text-sm text-[var(--cms-text-muted)]">
            {isArabic
              ? "المقالات التي قمت بحفظها على هذا المتصفح للعودة إليها لاحقاً."
              : "Stories you bookmarked in this browser for later reading."}
          </p>
        </header>

        {loading ? (
          <p className="py-12 text-center text-sm text-[var(--cms-text-muted)]">
            {isArabic ? "جاري التحميل..." : "Loading saved stories..."}
          </p>
        ) : items.length === 0 ? (
          <div className="rounded-[var(--cms-radius)] border border-[var(--cms-border)] bg-[var(--cms-surface)] p-12 text-center">
            <Bookmark className="mx-auto h-8 w-8 text-[var(--cms-text-muted)]/50" />
            <p className="mt-3 text-sm text-[var(--cms-text-muted)]">
              {isArabic
                ? "لم تقم بحفظ أي مقالات بعد."
                : "You haven't saved any stories yet."}
            </p>
            <Link
              to="/"
              className="mt-4 inline-block rounded-[var(--cms-radius)] bg-[var(--cms-primary)] px-5 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              {isArabic ? "تصفح الرئيسية" : "Browse Front Page"}
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div key={item.id} className="relative">
                <ArticleCard article={item} locale={locale} />
                <button
                  type="button"
                  onClick={() => removeBookmark(item.id)}
                  aria-label={isArabic ? "إزالة من المحفوظات" : "Remove bookmark"}
                  className="absolute top-3 end-3 inline-flex items-center gap-1 rounded-[var(--cms-radius)] bg-[#0b0e14]/85 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-red-700"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{isArabic ? "إزالة" : "Remove"}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </MagazineShell>
  );
}
