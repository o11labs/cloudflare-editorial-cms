# EdgePress

**Serverless, WordPress-class editorial CMS built natively for Cloudflare Workers.**

EdgePress runs 100% at the edge on **Cloudflare Workers**, **React Router v7 (SSR)**, **D1 (SQLite + FTS5)**, **KV**, **Workers AI**, **Optional R2**, and **Cron Triggers** — with zero origin servers, zero cold starts, and full **English / Arabic (LTR / RTL)** support.

---

## Core Architecture

- **Edge Runtime**: Cloudflare Workers with Static Assets (`workers/app.ts`), serving SSR React Router v7 routes (`app/routes/`) and scheduled Cron tasks (`*/5 * * * *`).
- **Database**: Cloudflare D1 with Drizzle ORM (`app/db/schema.ts`, `drizzle/0001_init.sql`) and SQLite FTS5 full-text search (`articles_fts`).
- **Caching & Edge State**: Cloudflare KV (`CACHE_KV`) for edge-cached public pages (`withEdgeCache`), targeted cache invalidation (`purgeContentCache`), buffered view counts, story reactions, reader polls, and live blog timelines.
- **Optional Media Storage**: Cloudflare R2 (`MEDIA_BUCKET`) is optional and commented out in `wrangler.toml` until enabled; static cover photography in `public/images/covers/` and client-side WebP compression (`MediaPickerModal.tsx`) work out of the box.
- **Authentication & RBAC**: Edge-native WebCrypto `PBKDF2-SHA256` password hashing and `HMAC-SHA256` signed HTTP-only session cookies (`app/lib/auth.server.ts`), optional Cloudflare Turnstile verification, and role-based access (`admin`, `editor`, `author`).

---

## WordPress-Style Pluggable Theme System (`app/themes/`)

Themes are registered as standalone modules under `app/themes/` and managed from **Admin → Themes** (`/admin/themes`) and **Admin → Appearance** (`/admin/appearance`):

- **Included Themes**:
  - `modern-magazine` (*Modern Digital Magazine*): Elevated Bento cards, frosted-glass sticky nav, `max-w-7xl` layout, dark footer.
  - `noir-press` (*Noir Press*): High-contrast broadsheet masthead, sharp bordered cards, deep ink `#090d16` footer.
  - `minimal-journal` (*Minimal Journal*): Airy `max-w-5xl` longform layout, editorial-flat cards, light paper footer.
- **Developing a Custom Theme**:
  1. Create `app/themes/<my-theme>/index.ts` exporting a `CmsTheme` (`id`, `name`, `description`, `author`, `version`, `previewColors`, `defaultRadius`, `layout`, `cssVariables`, `supports`).
  2. Register it in `app/themes/registry.ts` inside `REGISTERED_THEMES`.
  3. Activate it in **Admin → Themes** (`/admin/themes`) and optionally add **Custom Theme CSS** in **Admin → Appearance**.

---

## Custom Homepage Blocks (`13` Block Types)

Manage, reorder, and 1-click add blocks in **Admin → Appearance**:

| Block Type | Purpose |
| :--- | :--- |
| `breaking_bar` | Live breaking news ticker |
| `hero_spotlight` | Featured story + side headlines Bento hero |
| `category_grid` | Section spotlight (`{ "categorySlug": "technology", "limit": 4 }`) |
| `latest_stream` | Main feed + sticky Trending sidebar (`{ "limit": 8 }`) |
| `video_strip` | Dark Cinema video showcase |
| `photo_gallery` | Visual Bento photo grid |
| `poll` | KV-backed interactive Reader Poll (`{ "pollId", "question", "options": [...] }`) |
| `quote_callout` | Editorial quote / manifesto banner (`{ "quote", "author", "role", "tone": "dark" }`) |
| `author_spotlight` | Active newsroom authors grid |
| `topic_hubs` | Category explorer cards with color accents |
| `cta_banner` | Membership / promo callout (`{ "badge", "headline", "description", "buttonLabel", "buttonUrl" }`) |
| `ad_slot` | AdSense / sponsor banner |
| `newsletter_cta` | Daily briefing subscription card |

---

## Post Formats, Post Headers & Newsroom Studio (`/admin`)

- **6 Post Formats**: `article`, `opinion-essay`, `video-report`, `gallery`, `review-scorecard` (0–10 rating, Pros & Cons), `live-blog`.
- **5 Post Header Types**: `standard` (Classic Magazine), `full-bleed-hero`, `split-editorial` (50/50), `minimal-centered`, and `dark-cinema`.
- **Workers AI Copilot**: One-click headline variations, In-Brief summaries, and EN↔AR draft translation via `/api/admin/ai` (`[ai]` binding in `wrangler.toml`, included in Cloudflare's free allocation).
- **Live Blog Coverage**: Timestamped pinned updates via `/api/live-updates` with 15-second auto-refresh on public articles.
- **Editorial Workflow**: HMAC-signed expiring draft preview links (`/preview/:id?token=...`), live `0–100` SEO & Readability Scorecard, inline Revision Diff Viewer, **Editorial Calendar** (`/admin/calendar`), and inline **Quick Edit** + bulk actions in `/admin/articles`.
- **Site Control Center (`/admin/settings`)**: Admin-only language (`en` / `ar`) & LTR/RTL direction, announcement banner, granular reader feature toggles, comment moderation mode (`auto` vs `manual` pre-approval), Cloudflare Web Analytics & Google Site Verification, and Maintenance Mode.
- **SEO, Engagement & PWA**: `⌘K` / `Ctrl+K` instant FTS5 search modal, KV story reactions, threaded comments with upvoting & sorting, `/saved` reading list, dynamic `/og/:slug.svg`, JSON-LD `NewsArticle` schema, `/sitemap.xml`, `/news-sitemap.xml`, `/rss.xml`, `/robots.txt`, `/ads.txt`, `/manifest.webmanifest`, and offline caching service worker (`public/sw.js`).

---

## Open-Source Core (MIT) vs EdgePress Pro

**EdgePress Core** (this repository) is 100% open source under the [MIT License](LICENSE). Future **EdgePress Pro** modules plug in via `app/lib/edition.ts`:

| Capability | EdgePress Core (MIT) | EdgePress Pro (Planned) |
| :--- | :---: | :---: |
| Unlimited Articles, Pages, Categories & Tags | ✅ | ✅ |
| Pluggable Theme System & 13 Custom Blocks | ✅ | ✅ |
| 6 Post Formats & 5 Post Header Layouts | ✅ | ✅ |
| Workers AI Copilot, Live Blog & Editorial Calendar | ✅ | ✅ |
| Threaded Comments, Reactions, Polls & PWA | ✅ | ✅ |
| Paid Memberships, Metered Paywalls & Stripe Checkout | — | Planned |
| Email Newsletter Broadcasts & Automated Digests | — | Planned |
| Custom Post Types & Fields (Directories, Events, Jobs) | — | Planned |
| Direct Sponsor & Native Ad Campaign Manager | — | Planned |
| Editorial Approval Notes & Contributor Payout Tracking | — | Planned |
| Bulk AI Translation & Internal Linking Automation | — | Planned |

---

## Local Development, Tests & Build

```bash
npm install
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply cms-db --local
npm run dev
```

Run verification:

```bash
npm run typecheck
npm test
npm run build
```

---

## Production Deployment (Cloudflare Workers)

1. Create a D1 database (`cms-db`) and KV namespace (`CACHE_KV`) in the Cloudflare Dashboard or via Wrangler, and set their IDs in `wrangler.toml`.
2. Apply `drizzle/0001_init.sql` to your remote D1 database (`npx wrangler d1 execute cms-db --remote --file=drizzle/0001_init.sql` or via Cloudflare D1 Console).
3. Set `SESSION_SECRET` (and optional `TURNSTILE_SECRET_KEY`) in **Workers & Pages → Settings → Variables and Secrets**.
4. Connect your GitHub repository in **Cloudflare Workers Builds** (`npm run build` / `npx wrangler deploy`).
5. Visit `/admin` to complete `/admin/setup` and load demo content.
