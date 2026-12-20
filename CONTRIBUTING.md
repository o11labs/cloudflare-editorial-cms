# Contributing to EdgePress

Thank you for helping make **EdgePress** the best open-source editorial CMS for Cloudflare Workers!

## Local Setup

```bash
git clone https://github.com/o11labs/cloudflare-editorial-cms.git
cd cloudflare-editorial-cms
npm install
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply cms-db --local
npm run dev
```

## Verification Checklist

Before opening a pull request, please ensure all checks pass:

```bash
npm run typecheck
npm test
npm run build
```

## Developing Themes

1. Create a new folder under `app/themes/<your-theme>/index.ts`.
2. Export a `CmsTheme` object matching `app/themes/types.ts`.
3. Register it in `app/themes/registry.ts`.
4. Test activating and rendering it via `/admin/themes`.

## License

By contributing, you agree that your contributions to **EdgePress Core** are licensed under the [MIT License](LICENSE).
