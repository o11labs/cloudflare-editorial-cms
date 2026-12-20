# Cloudflare Dynamic Editorial CMS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full-stack, dynamic, WordPress-class editorial CMS on Cloudflare Workers with Static Assets, featuring a premium bilingual (RTL/LTR) magazine frontend and a full `/admin` studio with 1:1 live preview.

**Architecture:** Single React Router v7 (SSR) application deployed as a Cloudflare Worker with Static Assets (`workers/app.ts`) exporting both `fetch` and `scheduled`. Data lives in Cloudflare D1 (Drizzle ORM + FTS5), media variants in Cloudflare R2, edge caching and buffered view counters in Cloudflare KV / Cache API, and content services are decoupled from HTTP routes to support future Blogger/WordPress importers.

**Tech Stack:** React Router v7, TypeScript, Tailwind CSS v4, Drizzle ORM, Cloudflare D1 / R2 / KV / Workers Cron, TipTap Rich Text Editor, WebCrypto (`crypto.subtle`), Vitest, Playwright.

**Spec:** [2026-12-19-cloudflare-cms-design.md](file:///f:/Work/Dev/CF/CMS/docs/superpowers/specs/2026-12-19-cloudflare-cms-design.md)

## Global Constraints

- 100% Cloudflare serverless stack: Workers with Static Assets, D1 (SQLite + FTS5), R2, KV, Cron Trigger (`*/5 * * * *`).
- Edge runtime compatibility only: use Web Standards APIs (`crypto.subtle`, `Request`, `Response`); zero Node-only native C++ binaries.
- First-class bilingual RTL (`ar`) and LTR (`en`) support using CSS logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`).
- No monolithic static HTML dumps, no rebuild-to-publish, no duplicated article rows across categories, and no unauthenticated admin mutations.
- Content creation services must be decoupled from HTTP route handlers (with `external_id` / redirect readiness) so future Blogger Atom XML and WordPress WXR importers can plug in cleanly.

## Review Focus

- **Arabic & duplicate slugs:** Submitting an Arabic title or duplicate slug must produce a URL-safe, auto-suffixed unique slug (`-2`, `-3`) rather than a D1 UNIQUE 500 error (tested in Task 5).
- **XSS in `content_html` & embeds:** `<script>` tags, `onerror=` attributes, and `javascript:` URLs in article content or embeds must be sanitized/rejected before public render (tested in Task 5).
- **Auth & RBAC enforcement:** Unauthenticated requests to `/admin/*` or `/api/admin/*` must return `401`/redirect, and `author` role attempting `admin`-only actions must return `403` (tested in Task 3 & Task 6).
- **Edge cache invalidation:** Publishing, updating, or deleting an article must purge affected homepage, category, article, `sitemap.xml`, and `rss.xml` cache keys immediately (tested in Task 6).
- **FTS5 special-character safety:** Search queries containing `"`, `*`, `-`, or punctuation must be escaped/sanitized so `/search` never throws an FTS5 syntax error (tested in Task 5).

---

## File Structure Overview

- `wrangler.toml`, `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts` — Project & Cloudflare Worker bindings
- `workers/app.ts` — Worker `fetch` (React Router request handler + `/media/:key` + `/api/*`) & `scheduled` (Cron) entrypoints
- `app/db/schema.ts`, `app/db/client.ts`, `drizzle/0001_init.sql` — D1 Drizzle schema, FTS5 virtual table, and initial migration
- `app/lib/auth.server.ts`, `app/lib/cache.server.ts`, `app/lib/sanitize.server.ts`, `app/lib/slug.ts` — Auth, caching, sanitization, and slug utilities
- `app/services/seed.server.ts`, `app/services/articles.server.ts`, `app/services/taxonomy.server.ts`, `app/services/media.server.ts`, `app/services/cron.server.ts` — Core business logic decoupled from routes
- `app/components/theme/*` — Public magazine UI (`MagazineShell`, `Masthead`, `CategoryNav`, `BreakingTicker`, `HomepageRenderer`, `ArticleView`, `PageView`, `SearchView`) shared with 1:1 admin preview
- `app/components/admin/*` — Admin layout, TipTap block editor, R2 media picker, live preview pane, homepage block builder
- `app/routes/*` — Public routes (`_index`, `article.$slug`, `page.$slug`, `category.$slug`, `tag.$slug`, `author.$slug`, `search`, `videos`, `sitemap[.]xml`, `rss[.]xml`, `robots[.]txt`, `ads[.]txt`) and Admin routes (`admin.*`)
- `tests/*` — Vitest unit/integration tests and Playwright E2E tests

---

### Task 1: Project Scaffolding, Wrangler Bindings & Vitest Setup

**Files:**
- Create: `package.json`, `wrangler.toml`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `workers/app.ts`, `app/root.tsx`, `app/app.css`
- Test: `tests/worker.test.ts`

**Interfaces:**
- Produces: `Env` interface (`DB: D1Database`, `MEDIA_BUCKET: R2Bucket`, `CACHE_KV: KVNamespace`, `SESSION_SECRET: string`, `TURNSTILE_SITE_KEY?: string`, `TURNSTILE_SECRET_KEY?: string`) in `workers/env.ts`; Worker `default { fetch, scheduled }` in `workers/app.ts`.

- [ ] **Step 1: Initialize git repo and scaffold dependencies**
  Run `git init` and create `package.json` with React 19, `react-router`, `@react-router/dev`, `@cloudflare/vite-plugin`, `drizzle-orm`, `drizzle-kit`, `tailwindcss`, `@tailwindcss/vite`, `@tiptap/react`, `@tiptap/starter-kit`, `lucide-react`, `vitest`, `@cloudflare/vitest-pool-workers`, and `wrangler`.
- [ ] **Step 2: Configure `wrangler.toml` and `workers/env.ts`**
  Define `main = "workers/app.ts"`, `[assets]` directory, `[[d1_databases]]` (`DB`), `[[r2_buckets]]` (`MEDIA_BUCKET`), `[[kv_namespaces]]` (`CACHE_KV`), and `[triggers] crons = ["*/5 * * * *"]`.
- [ ] **Step 3: Write failing smoke test in `tests/worker.test.ts`**
  Assert that `worker.fetch` responds with HTTP `200` on `/` and `worker.scheduled` is defined and resolves cleanly.
- [ ] **Step 4: Run test to verify it fails**
  Run: `npx vitest run tests/worker.test.ts` -> Expected: FAIL (module not found).
- [ ] **Step 5: Implement `workers/app.ts`, `vite.config.ts`, `app/root.tsx`, `app/app.css`**
  Wire React Router v7 `createRequestHandler` inside `workers/app.ts` and configure Tailwind CSS v4 in `app/app.css`.
- [ ] **Step 6: Run test to verify it passes**
  Run: `npx vitest run tests/worker.test.ts` -> Expected: PASS.
- [ ] **Step 7: Commit**
  `git add . && git commit -m "chore: scaffold React Router v7 Cloudflare Worker with D1/R2/KV bindings"`

---

### Task 2: D1 Schema, Migrations & FTS5 Search Virtual Table

**Files:**
- Create: `app/db/schema.ts`, `app/db/client.ts`, `drizzle.config.ts`, `drizzle/0001_init.sql`
- Test: `tests/db/schema.test.ts`

**Interfaces:**
- Consumes: `Env.DB` from `workers/env.ts`.
- Produces: `getDb(env.DB)` in `app/db/client.ts`; all Drizzle table exports (`users`, `sessions`, `categories`, `tags`, `media`, `articles`, `articleCategories`, `articleTags`, `articleRevisions`, `pages`, `menus`, `menuItems`, `homepageBlocks`, `siteSettings`, `contactSubmissions`, `newsletterSubscribers`, `redirects`) in `app/db/schema.ts`.

- [ ] **Step 1: Write failing schema & FTS5 test in `tests/db/schema.test.ts`**
  Apply `drizzle/0001_init.sql` against test D1, insert a user, category, and article, and query `articles_fts` to assert full-text match returns the article ID.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/db/schema.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `app/db/schema.ts`, `app/db/client.ts`, and `drizzle/0001_init.sql`**
  Include `external_id` on `articles`/`pages`/`categories` and `redirects` table (`from_path`, `to_path`, `status_code`) for future Blogger/WordPress importer readiness. Create `articles_fts` virtual table in `drizzle/0001_init.sql`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/db/schema.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/db drizzle drizzle.config.ts tests/db && git commit -m "feat(db): add D1 Drizzle schema, redirects, and FTS5 search table"`

---

### Task 3: WebCrypto Authentication, Sessions & Role Guards

**Files:**
- Create: `app/lib/auth.server.ts`, `app/routes/admin.login.tsx`, `app/routes/admin.setup.tsx`, `app/routes/admin.logout.tsx`
- Test: `tests/lib/auth.test.ts`

**Interfaces:**
- Consumes: `getDb`, `users`, `sessions` from `app/db/*`.
- Produces: `hashPassword(password: string): Promise<string>`, `verifyPassword(password: string, stored: string): Promise<boolean>`, `createSession(db, userId, secret): Promise<{ cookie: string }>`, `getSessionUser(request, env): Promise<SessionUser | null>`, `requireAuth(request, env, allowedRoles?: UserRole[]): Promise<SessionUser>`, `hasAnyUsers(db): Promise<boolean>`.

- [ ] **Step 1: Write failing auth & RBAC tests in `tests/lib/auth.test.ts`**
  Test:
  1. `hashPassword` + `verifyPassword` succeeds for matching password and fails for wrong password.
  2. `requireAuth` throws `401` Response when unauthenticated.
  3. `requireAuth(req, env, ['admin'])` throws `403` Response when logged-in user has role `'author'`.
  4. `createSession` + `getSessionUser` round-trips user id and role via signed HTTP-only cookie.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/lib/auth.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `app/lib/auth.server.ts` using `crypto.subtle` PBKDF2 + HMAC-SHA256**
  Implement session table persistence + cookie signing, plus `/admin/setup` (creates first `admin` only when `users` is empty), `/admin/login` (with optional Turnstile verification), and `/admin/logout`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/lib/auth.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/lib/auth.server.ts app/routes/admin.login.tsx app/routes/admin.setup.tsx app/routes/admin.logout.tsx tests/lib/auth.test.ts && git commit -m "feat(auth): add WebCrypto PBKDF2 auth, HTTP-only sessions, and RBAC guards"`

---

### Task 4: Demo Seed Service

**Files:**
- Create: `app/services/seed.server.ts`
- Test: `tests/services/seed.test.ts`

**Interfaces:**
- Consumes: `getDb`, schema tables, `hashPassword`.
- Produces: `seedDemoData(db, options?: { adminEmail?: string }): Promise<{ seeded: boolean }>` (idempotent—skips if categories/articles already exist).

- [ ] **Step 1: Write failing seed test in `tests/services/seed.test.ts`**
  Call `seedDemoData(db)` twice; assert first call returns `{ seeded: true }`, populates >= 5 categories, >= 6 articles (including breaking & featured), >= 4 static pages, menus, homepage blocks, and `site_settings`; second call returns `{ seeded: false }` without duplicating rows.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/services/seed.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `app/services/seed.server.ts`**
  Seed rich bilingual-ready demo content (categories like News, Tech, Trending, Culture, Sports; demo articles with formatted TipTap JSON + HTML; About, Editorial Policy, Privacy, Contact pages; header/footer menus; default `homepage_blocks` & `site_settings`).
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/services/seed.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/services/seed.server.ts tests/services/seed.test.ts && git commit -m "feat(seed): add idempotent demo content seed service"`

---

### Task 5: Content, Taxonomy & Search Services (Articles, Revisions, Pages, Sanitization)

**Files:**
- Create: `app/lib/slug.ts`, `app/lib/sanitize.server.ts`, `app/services/articles.server.ts`, `app/services/taxonomy.server.ts`
- Test: `tests/services/articles.test.ts`

**Interfaces:**
- Consumes: `getDb`, `articles`, `articleCategories`, `articleTags`, `articleRevisions`, `articlesFts`, `pages`, `categories`, `tags`, `menus`, `menuItems`, `homepageBlocks`, `siteSettings`.
- Produces:
  - `generateUniqueSlug(db, table, titleOrSlug, excludeId?): Promise<string>`
  - `sanitizeArticleHtml(html: string): string`
  - `createArticle(db, input, userId)`, `updateArticle(db, id, input, userId)`, `deleteArticle(db, id)`, `restoreRevision(db, articleId, revisionId, userId)`, `getArticleBySlug(db, slug, includeDrafts?)`, `listArticles(db, filters)`, `searchArticlesFts(db, query, limit, offset)`
  - `upsertPage`, `upsertCategory`, `upsertTag`, `saveMenu`, `saveHomepageBlocks`, `getSiteSettings`, `updateSiteSettings`.

- [ ] **Step 1: Write failing tests in `tests/services/articles.test.ts`**
  Include Review Focus tests:
  1. **Arabic & duplicate slugs:** Creating two articles titled `"أخبار اليوم العاجلة"` produces unique URL-safe slugs (e.g., transliterated/normalized or fallback slug + `-2`) with no UNIQUE error.
  2. **XSS sanitization:** `sanitizeArticleHtml('<p>Hi</p><script>alert(1)</script><img src="x" onerror="alert(2)">')` strips `<script>` and `onerror`.
  3. **Revision history & restore:** Updating an article records a revision; `restoreRevision` reverts title and content.
  4. **FTS5 special-character safety:** `searchArticlesFts(db, 'test "quote * -bad')` executes without throwing and returns matching results cleanly.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/services/articles.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `app/lib/slug.ts`, `app/lib/sanitize.server.ts`, `app/services/articles.server.ts`, `app/services/taxonomy.server.ts`**
  Compute reading time, sync `articles_fts` on create/update/delete, and keep services free of `Request`/`Response` objects so future Blogger/WordPress importers can call them directly.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/services/articles.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/lib/slug.ts app/lib/sanitize.server.ts app/services/articles.server.ts app/services/taxonomy.server.ts tests/services/articles.test.ts && git commit -m "feat(cms): add article, revision, taxonomy, sanitization, and FTS5 search services"`

---

### Task 6: Edge Cache, R2 Media Variants & View-Count / Scheduled Cron

**Files:**
- Create: `app/lib/cache.server.ts`, `app/services/media.server.ts`, `app/services/cron.server.ts`, `app/routes/api.admin.media.upload.ts`, `app/routes/media.$key.ts`, `app/routes/api.articles.$id.view.ts`
- Modify: `workers/app.ts`
- Test: `tests/services/media-cache-cron.test.ts`

**Interfaces:**
- Consumes: `Env.MEDIA_BUCKET`, `Env.CACHE_KV`, `Env.DB`, `requireAuth`.
- Produces: `withEdgeCache(kv, key, ttlSeconds, fetcher)`, `purgeContentCache(kv, slugs?)`, `uploadMediaVariants(bucket, db, files, userId)`, `deleteMedia(bucket, db, mediaId)`, `runScheduledTasks(env)`.

- [ ] **Step 1: Write failing tests in `tests/services/media-cache-cron.test.ts`**
  Test:
  1. Unauthenticated `POST /api/admin/media/upload` returns `401`.
  2. Authenticated upload stores `thumb`/`card`/`hero` WebP keys in R2 + `media` row in D1, and `GET /media/:key` serves with `Cache-Control: public, max-age=31536000, immutable`.
  3. `purgeContentCache` clears cached homepage, article, category, `sitemap.xml`, and `rss.xml` keys.
  4. `runScheduledTasks` publishes an article whose `scheduled_at <= now` and flushes buffered KV view counts into `articles.view_count`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/services/media-cache-cron.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement cache, media, view beacon, and cron modules + wire `scheduled` in `workers/app.ts`**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/services/media-cache-cron.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/lib/cache.server.ts app/services/media.server.ts app/services/cron.server.ts app/routes/api.admin.media.upload.ts app/routes/media.\$key.ts app/routes/api.articles.\$id.view.ts workers/app.ts tests/services/media-cache-cron.test.ts && git commit -m "feat(edge): add KV edge cache invalidation, R2 media variants, and Cron worker"`

---

### Task 7: Public Editorial Magazine Theme & SEO Routes

**Files:**
- Create: `app/components/theme/ThemeTokens.tsx`, `app/components/theme/MagazineShell.tsx`, `app/components/theme/Masthead.tsx`, `app/components/theme/CategoryNav.tsx`, `app/components/theme/BreakingTicker.tsx`, `app/components/theme/HomepageRenderer.tsx`, `app/components/theme/ArticleView.tsx`, `app/components/theme/PageView.tsx`, `app/components/theme/SearchView.tsx`
- Create: `app/routes/_index.tsx`, `app/routes/article.$slug.tsx`, `app/routes/page.$slug.tsx`, `app/routes/category.$slug.tsx`, `app/routes/tag.$slug.tsx`, `app/routes/author.$slug.tsx`, `app/routes/search.tsx`, `app/routes/videos.tsx`, `app/routes/sitemap[.]xml.ts`, `app/routes/rss[.]xml.ts`, `app/routes/robots[.]txt.ts`, `app/routes/ads[.]txt.ts`, `app/routes/api.contact.ts`, `app/routes/api.newsletter.ts`
- Test: `tests/routes/public-seo.test.ts`

**Interfaces:**
- Consumes: `articles.server.ts`, `taxonomy.server.ts`, `cache.server.ts`.
- Produces: Reusable `<ArticleView article={...} related={...} settings={...} />` and `<PageView page={...} />` components (reused 1:1 in Task 8 live preview) and all public SSR + XML/TXT routes.

- [ ] **Step 1: Write failing public & SEO route tests in `tests/routes/public-seo.test.ts`**
  Assert `/` renders configured `homepage_blocks`, `/article/:slug` renders JSON-LD + OpenGraph tags + RTL/LTR `dir`, `/sitemap.xml` and `/rss.xml` return valid XML with `application/xml`, and `POST /api/contact` + `POST /api/newsletter` persist to D1.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/routes/public-seo.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement theme components and public routes**
  Include 3 theme presets (*Editorial Magazine*, *Viral Trend Portal*, *Minimal Journal*), Light/Dark mode toggle, RTL/LTR logical CSS, auto-generated Table of Contents, social share bar, video/reel embeds, and AdSense slot placeholders.
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/routes/public-seo.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/components/theme app/routes tests/routes/public-seo.test.ts && git commit -m "feat(public): add premium WordPress-style magazine theme, SEO routes, and public forms"`

---

### Task 8: Admin Studio — Dashboard, TipTap Block Editor & 1:1 Live Preview

**Files:**
- Create: `app/components/admin/AdminLayout.tsx`, `app/components/admin/RichEditor.tsx`, `app/components/admin/MediaPickerModal.tsx`, `app/components/admin/SeoPreviewCard.tsx`, `app/routes/admin.tsx`, `app/routes/admin._index.tsx`, `app/routes/admin.articles._index.tsx`, `app/routes/admin.articles.$id.tsx`
- Test: `tests/routes/admin-articles.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `articles.server.ts`, `ArticleView` from `app/components/theme/ArticleView.tsx`.
- Produces: Full `/admin` shell, KPI dashboard, and article editor with split-pane/toggleable **1:1 Live Preview** using `<ArticleView />`.

- [ ] **Step 1: Write failing admin article tests in `tests/routes/admin-articles.test.ts`**
  Assert `/admin` redirects unauthenticated users to `/admin/login` (or `/admin/setup` if no users), `/admin/articles/new` creates a draft, and `/admin/articles/:id` updates status to `published` and triggers cache purge.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/routes/admin-articles.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement `AdminLayout`, `RichEditor` (TipTap + R2 media insertion + YouTube/FB/TikTok embeds), `SeoPreviewCard`, and `/admin/articles/*` routes**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/routes/admin-articles.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/components/admin app/routes/admin*.tsx tests/routes/admin-articles.test.ts && git commit -m "feat(admin): add dashboard, TipTap block editor, revisions, and 1:1 live preview"`

---

### Task 9: Admin Studio — Pages, Media Library, Taxonomy, Menus, Appearance, Inbox & Settings

**Files:**
- Create: `app/lib/image-resize.client.ts`, `app/routes/admin.pages._index.tsx`, `app/routes/admin.pages.$id.tsx`, `app/routes/admin.media.tsx`, `app/routes/admin.categories.tsx`, `app/routes/admin.tags.tsx`, `app/routes/admin.menus.tsx`, `app/routes/admin.appearance.tsx`, `app/routes/admin.inbox.tsx`, `app/routes/admin.users.tsx`, `app/routes/admin.settings.tsx`
- Test: `tests/routes/admin-modules.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `taxonomy.server.ts`, `media.server.ts`, `cache.server.ts`.
- Produces: Complete admin management screens for pages, R2 media (client-side WebP `thumb`/`card`/`hero` conversion before upload), categories/tags, menus, homepage block builder & theme customizer, inbox with CSV export, user management (`admin`-only), and site settings.

- [ ] **Step 1: Write failing admin module tests in `tests/routes/admin-modules.test.ts`**
  Assert `admin` can update `site_settings` & `homepage_blocks`, export `/admin/inbox` CSV, and manage users, while `editor` receives `403` on `/admin/users`.
- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run tests/routes/admin-modules.test.ts` -> Expected: FAIL.
- [ ] **Step 3: Implement client WebP resizer and all remaining `/admin/*` routes**
- [ ] **Step 4: Run test to verify it passes**
  Run: `npx vitest run tests/routes/admin-modules.test.ts` -> Expected: PASS.
- [ ] **Step 5: Commit**
  `git add app/lib/image-resize.client.ts app/routes/admin.*.tsx tests/routes/admin-modules.test.ts && git commit -m "feat(admin): add pages, R2 media library, menus, appearance customizer, inbox, and settings"`

---

### Task 10: End-to-End Verification & Polish

**Files:**
- Create: `tests/e2e/cms.spec.ts`, `playwright.config.ts`
- Modify: `README.md` (setup, local Wrangler D1 migration, deploy commands)

**Interfaces:**
- Consumes: Running local Wrangler/Vite dev server with D1/R2/KV mocks.
- Produces: Verified end-to-end flows across desktop and mobile viewports in both RTL and LTR.

- [ ] **Step 1: Write Playwright E2E spec `tests/e2e/cms.spec.ts`**
  Verify:
  1. First-run `/admin/setup` + demo seed -> `/` renders premium magazine homepage with zero console errors.
  2. Creating & publishing an article with 1:1 live preview -> appears immediately on `/`, `/article/:slug`, and `/search`.
  3. Switching theme preset & RTL/LTR direction in `/admin/appearance` updates public layout cleanly on desktop (`1280x800`) and mobile (`375x812`).
- [ ] **Step 2: Run full Vitest + Playwright suites**
  Run: `npx vitest run && npx playwright test` -> Expected: PASS (all tests green).
- [ ] **Step 3: Run typecheck and production build**
  Run: `npx tsc --noEmit && npm run build` -> Expected: Exit code 0.
- [ ] **Step 4: Commit**
  `git add tests/e2e playwright.config.ts README.md && git commit -m "test(e2e): add Playwright verification suite and deployment docs"`
