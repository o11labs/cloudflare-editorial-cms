# Cloudflare Dynamic Editorial CMS — Design Specification

**Date:** 2026-12-19
**Status:** Draft (Pending User Approval)
**Target Workspace:** `f:\Work\Dev\CF\CMS`

---

## 1. Intent & Why

The reference site (`hekayettrend.pages.dev`) demonstrates an Arabic viral/trending news portal hosted on Cloudflare Pages, but it is currently a single static `index.html` containing hundreds of inline articles, a hash-based modal reader, duplicated category entries, no search, no dedicated article URLs, and no admin panel.

This project replaces that static pattern with a **true, production-grade, dynamic CMS built natively on Cloudflare**. It is designed to give publishers a **premium WordPress-magazine look and feel** on the public site paired with a **full `/admin` studio**—without PHP servers, MySQL bottlenecks, or plugin bloat.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Dynamic Content Management:** Full CRUD for Articles, Static Pages, Categories, Tags, Media, Navigation Menus, Homepage Sections, Users, and Site Settings.
- **Premium WordPress-Class Public Theme:** Editorial magazine layouts (breaking ticker, featured hero/slider, category grids, video/reel strip, gallery, author cards, related posts, table of contents), responsive mobile drawer, light/dark mode toggle, and switchable theme presets.
- **Bilingual RTL & LTR Support (Agent Call):** First-class support for both **Arabic (RTL)** and **English (LTR)** controlled via Site Settings using CSS logical properties, so the CMS works seamlessly for Arabic portals like Hekayet Trend or English publications.
- **True 1:1 Live Preview:** The `/admin` editor renders drafts using the exact same React components as the public site.
- **First-Class SEO & Performance:** Dedicated SSR URLs (`/article/:slug`, `/page/:slug`), OpenGraph/Twitter cards, JSON-LD (`NewsMediaOrganization`, `Article`, `BreadcrumbList`), dynamic `sitemap.xml`, `rss.xml`, `robots.txt`, `ads.txt`, and edge caching with instant invalidation on publish.
- **Scheduled Publishing & Revisions:** Automatic cron-triggered publishing for scheduled posts and revision history with one-click restore.

### Non-Goals
- Compatibility with legacy WordPress PHP themes or `.php` plugins.
- E-commerce / shopping cart / payment checkout functionality.
- Server-side video transcoding (videos are embedded from YouTube/Facebook/TikTok or uploaded as ready-to-serve MP4/WebM files in R2).
- Native iOS/Android apps.

### Anti-Goals
- **No monolithic static HTML dumps:** Articles are never all bundled into `index.html`.
- **No rebuild-to-publish:** Publishing or editing content updates D1 and purges edge cache immediately—never triggers a CI/CD build.
- **No duplicated content records:** An article belongs to a primary category and optional secondary categories via a join table rather than duplicating article rows.
- **No unauthenticated admin mutations:** Every `/admin` and `/api/admin/*` route enforces session auth and role checks.

---

## 3. Technical Constraints

- **100% Cloudflare Serverless Stack:**
  - **Compute, SSR & Cron (`[Agent Call]`):** Deployed as a unified **Cloudflare Worker with Static Assets** (React Router v7) rather than Cloudflare Pages, so SSR, `/admin`, static assets, and Cron Triggers share one `wrangler.toml` and deployment.
  - **Database & Search:** Cloudflare D1 (SQLite) with Drizzle ORM + D1 FTS5 virtual table for full-text search.
  - **Media Storage:** Cloudflare R2 bucket served via `/media/:key` with immutable cache headers.
  - **Edge Caching & Sessions:** Cloudflare KV + Cache API.
  - **Scheduled Jobs:** Cloudflare Workers Cron Trigger (`*/5 * * * *`) for scheduled publishing and flushing buffered view counts.
  - **Bot Protection (Optional):** Cloudflare Turnstile on login and public forms.
- **Edge Runtime Compatibility:** All server code must use Web Standards APIs (e.g., `crypto.subtle` for password hashing and session tokens; no Node-only native C++ addons).

---

## 4. Architectural Approaches Considered

| Approach | Summary | Trade-offs | Verdict |
| :--- | :--- | :--- | :--- |
| **1. Astro SSR + React Admin + Hono** | Astro renders public pages; a separate React SPA handles `/admin`; Hono serves `/api/*`. | Fastest raw public HTML with near-zero JS, but requires maintaining two UI component systems (public vs. admin preview). | Not chosen |
| **2. Unified Full-Stack (React Router v7 on Cloudflare)** | Single React Router v7 (SSR) app on Cloudflare Workers/Pages for both public magazine routes and `/admin`. | Slightly more client JS on public pages, but **one codebase**, shared TypeScript types, and **1:1 live preview** in the editor. | **Selected** |
| **3. Headless Worker + Static Rebuild** | Admin writes to D1/R2 and triggers static site rebuilds. | Slow rebuilds at scale; poor fit for instant publishing, live search, and scheduled posts. | Rejected |

**Decision:** The user selected **Approach #2 (Unified Full-Stack App)** for a cohesive, professional architecture with 1:1 live preview.

---

## 5. System Architecture & Data Model

### 5.1 High-Level Request Flow
1. **Public GET requests** (`/`, `/article/:slug`, `/category/:slug`, etc.) check Cloudflare edge cache / KV first. On miss, React Router v7 SSR loaders query D1, render HTML at the edge, and cache the response.
2. **Admin requests** (`/admin/*`) bypass public cache, verify an HTTP-only signed session cookie against D1/KV, and execute role-checked loaders/actions.
3. **Publish / Update / Delete mutations** write to D1 (and update `articles_fts`), record a revision if applicable, and purge affected cache keys in KV/Cache API immediately.
4. **Media uploads & responsive variants (`[Agent Call]`):** On upload in `/admin/media`, the browser generates WebP variants (`thumb` 400w, `card` 800w, `hero` 1400w) and streams them to an authenticated upload endpoint into **R2**, storing variant keys in `media` and serving via `/media/:key` with immutable cache headers. This works on both `*.workers.dev` and custom domains without requiring paid Cloudflare Image Resizing.
5. **View counting behind edge cache (`[Agent Call]`):** Cached article pages fire a lightweight client beacon (`POST /api/articles/:id/view`) that increments a buffered counter in **KV**. The 5-minute Cron Trigger flushes buffered counts to D1 `articles.view_count` in batches to avoid D1 write contention on viral traffic.

### 5.2 Core Database Schema (Cloudflare D1 / Drizzle ORM)
- **`users`**: `id`, `email` (unique), `name`, `slug`, `password_hash`, `role` (`admin | editor | author`), `avatar_media_id`, `bio`, `social_links_json`, `is_active`, `created_at`, `updated_at`.
- **`sessions`**: `id`, `user_id`, `token_hash`, `expires_at`, `created_at`.
- **`categories`**: `id`, `name`, `slug` (unique), `description`, `color`, `icon`, `parent_id` (nullable self-FK), `sort_order`, `show_in_nav`.
- **`tags`**: `id`, `name`, `slug` (unique).
- **`media`**: `id`, `r2_key`, `url`, `filename`, `mime_type`, `size_bytes`, `width`, `height`, `alt_text`, `caption`, `uploaded_by`, `created_at`.
- **`articles`**: `id`, `title`, `slug` (unique), `subtitle`, `excerpt`, `content_json` (TipTap/ProseMirror JSON), `content_html` (sanitized rendered HTML), `cover_media_id`, `status` (`draft | review | scheduled | published | archived`), `published_at`, `scheduled_at`, `author_id`, `primary_category_id`, `is_breaking`, `is_featured`, `video_url` (optional external/R2 video), `view_count`, `reading_time_min`, `seo_title`, `seo_description`, `og_media_id`, `created_at`, `updated_at`.
- **`article_categories`**: `article_id`, `category_id` (composite PK for secondary categories).
- **`article_tags`**: `article_id`, `tag_id` (composite PK).
- **`article_revisions`**: `id`, `article_id`, `title`, `content_json`, `saved_by`, `created_at`.
- **`articles_fts`**: D1 FTS5 virtual table indexing `article_id`, `title`, `excerpt`, `plain_text` for instant full-text search.
- **`pages`**: `id`, `title`, `slug` (unique), `template` (`default | full_width | landing | contact`), `content_json`, `content_html`, `status` (`draft | published`), `seo_title`, `seo_description`, `created_at`, `updated_at`.
- **`menus` & `menu_items`**: `location` (`header | footer | social`), `label`, `url_or_ref` (internal category/page/article or external URL), `target`, `parent_id`, `sort_order`.
- **`homepage_blocks`**: `id`, `type` (`breaking_bar | hero_spotlight | category_grid | latest_stream | video_strip | photo_gallery | ad_slot | newsletter_cta`), `title`, `config_json` (category filter, item count, layout variant), `sort_order`, `is_enabled`.
- **`site_settings`**: `key` (PK), `value_json` — stores site title, tagline, logo/favicon media IDs, locale (`ar | en`), direction (`rtl | ltr`), active theme preset, color tokens, AdSense client/slot IDs, social URLs, and `robots.txt` / `ads.txt` overrides.
- **`contact_submissions` (`[Agent Call]`):** `id`, `name`, `email`, `subject`, `message`, `status` (`unread | read | archived`), `created_at`.
- **`newsletter_subscribers` (`[Agent Call]`):** `id`, `email` (unique), `status` (`active | unsubscribed`), `created_at`.

### 5.3 Launch Scope & Demo Seed
- **Fresh Launch (User Decision):** No legacy `hekayettrend.pages.dev` scraper/importer is needed. The project launches clean with a rich idempotent seed script populating sample categories, tags, demo articles (including featured, breaking, and video-embedded posts), static pages (About, Editorial Policy, Privacy, Contact), navigation menus, and homepage blocks.
- **Future Extensibility — Blogger & WordPress Importers (User Note):** Keep content-creation services cleanly separated from HTTP routes and support optional `external_id` / `redirects` readiness so a future `/admin/import` module can parse Blogger Atom XML and WordPress WXR XML exports directly into articles, pages, categories, tags, and R2 media.

---

## 6. Public Frontend ("Premium WordPress Magazine")

### 6.1 Public Routes
- `/` — Dynamic homepage composed from `homepage_blocks`.
- `/article/:slug` — Dedicated article page with hero cover, category badge, author bio card, reading time, auto-generated Table of Contents, share buttons (Copy Link, X, Facebook, WhatsApp), video/social embeds, tags, related articles, and ad slots.
- `/page/:slug` — Dynamic static pages (About, Editorial Policy, Privacy, Terms, Contact).
- `/category/:slug`, `/tag/:slug`, `/author/:slug` — Paginated archive pages with sort/filter.
- `/search?q=...` — Instant FTS5 search with highlighted snippets and category filters.
- `/videos` — Dedicated video/reels hub.
- `/sitemap.xml`, `/rss.xml`, `/robots.txt`, `/ads.txt` — Dynamically generated from D1/Settings.

### 6.2 Visual & UX Standards
- **Theme Presets (Agent Call):** At least 3 switchable presets stored in `site_settings` (*Editorial Magazine*, *Viral Trend Portal*, *Minimal Journal*), plus primary/accent color customization.
- **Responsive & Accessible:** Clean masthead (no desktop text-squeezing), sticky category bar with mobile slide-out drawer, Light/Dark mode toggle persisted in `localStorage` + `prefers-color-scheme`, and `44px` minimum tap targets.

---

## 7. Full Admin Panel (`/admin`)

### 7.1 Authentication & Roles
- Email/password login (`/admin/login`) using WebCrypto PBKDF2 + HTTP-only `SameSite=Lax` session cookies.
- First-run setup wizard (`/admin/setup`) if `users` table is empty, creating the initial `admin` account.
- **Roles:**
  - `admin`: Full access (users, settings, theme, menus, all content).
  - `editor`: Manage/publish all articles, pages, categories, tags, media.
  - `author`: Create and edit own articles; submit for `review`.

### 7.2 Admin Modules
1. **Dashboard (`/admin`):** Summary KPIs (published, drafts, scheduled, total views), top trending articles, recent edits, and a Quick Draft box.
2. **Articles (`/admin/articles` & `/admin/articles/:id`):**
   - Filterable list (status, category, author, search) with bulk status actions.
   - **Rich Block Editor (TipTap):** Headings, paragraphs, lists, blockquotes, code blocks, callout boxes, tables, R2 image insertion, and YouTube/Facebook/TikTok/X embed blocks.
   - **1:1 Live Preview:** Split-pane or modal toggle rendering the exact public `<ArticleView />` component with unsaved draft state.
   - **Publishing & SEO Sidebar:** Status, scheduled date/time, primary + secondary categories, tags, breaking/featured flags, cover image, custom slug, SEO title/description with live SERP preview, and revision history drawer.
3. **Pages (`/admin/pages`):** Full CRUD using the same block editor + page template selector.
4. **Media Library (`/admin/media`):** Drag-and-drop R2 upload, optional client-side WebP conversion, grid/list view, alt-text & caption editor, search, and safe delete.
5. **Taxonomy & Menus (`/admin/categories`, `/admin/tags`, `/admin/menus`):** CRUD + drag-and-drop ordering for categories and header/footer/social menus.
6. **Homepage & Theme Customizer (`/admin/appearance`):** Drag-and-drop `homepage_blocks` builder, theme preset selector, color/font/RTL-LTR controls, logo/favicon picker, and AdSense slot configuration.
7. **Users, Inbox & Settings (`/admin/users`, `/admin/inbox`, `/admin/settings`):** Team management, Contact & Newsletter submissions inbox with CSV export (`[Agent Call]`), site metadata, `robots.txt`/`ads.txt` editor, and manual cache-purge button.

---

## 8. What's Left to the Builder

The implementation plan and engineering team may decide the following details without further user input:
- Exact Drizzle ORM migration files and SQLite index definitions.
- Exact TipTap extensions and sanitization library (e.g., `isomorphic-dompurify` or custom schema serializer).
- Specific Tailwind CSS v4 token values for the 3 theme presets and typography scale (e.g., `Cairo`/`Tajawal` for Arabic RTL, `Inter`/`Newsreader` or `Plus Jakarta Sans` for English LTR).
- Local development seed script (sample categories, pages, and demo articles) and Wrangler configuration (`wrangler.toml`).
- Automated test suite structure (Vitest + Playwright) for auth, CRUD, FTS5 search, and SSR rendering.
