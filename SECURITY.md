# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **EdgePress**, please do **not** open a public GitHub issue. Instead, report it privately via GitHub Security Advisories or contact the maintainers directly so we can investigate and patch it before disclosure.

## Security Architecture

- **Authentication**: Edge-native WebCrypto `PBKDF2-SHA256` password hashing (100,000 iterations) with per-user random salts and HMAC-SHA256 signed HTTP-only session cookies (`app/lib/auth.server.ts`).
- **Draft Preview Links**: Expiring HMAC-SHA256 signed tokens (`app/lib/preview-token.server.ts`) with `X-Robots-Tag: noindex, nofollow`.
- **SQL & FTS5 Safety**: Drizzle ORM parameterized queries and FTS5 query sanitization (`sanitizeFtsQuery`).
- **XSS Prevention**: Server-side HTML sanitization on article content and strict JSON-LD `<` escaping (`\u003c`).
- **Anti-Spam**: Optional Cloudflare Turnstile verification plus honeypot checks on comments and contact forms.
- **Secrets**: Never commit `.dev.vars` or `SESSION_SECRET`. Configure production secrets via `wrangler secret put` or Cloudflare Dashboard.
