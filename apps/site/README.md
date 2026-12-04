# openCook website

The public landing site for openCook: a static Astro site with no client-side JavaScript.

- **Content** lives in one place, `src/content.ts`. The pages, the structured data, `llms.txt` and `llms-full.txt` are all built from it, so a fact changes everywhere at once.
- **Screenshots** come straight from `docs/images` (the same ones the README uses), resized to WebP at build time.
- **Colours** are the app's own, from `libs/design-tokens`, in light and dark.

```bash
npx nx serve site     # http://localhost:4321
npx nx build site     # apps/site/dist
npx nx check site     # build, then check SEO basics (CI runs this)
```

## Search engines and AI assistants

Each page has a unique title and description, a canonical URL, Open Graph and Twitter tags, and one `h1`. Pages carry schema.org JSON-LD: `SoftwareApplication`, `SoftwareSourceCode`, `HowTo` (self-hosting), `FAQPage`, `TechArticle` and breadcrumbs. The site serves `sitemap.xml` and a `robots.txt` that welcomes search and AI crawlers. It also serves `llms.txt`, a short map of the site for language models, and `llms-full.txt`, the whole site as Markdown. `scripts/check-site.mjs` fails the build when any of this goes missing, or an internal link breaks.

## Deploying on Vercel

1. Import the repository and set **Root Directory** to `apps/site`. `vercel.json` installs from the repo root and builds with Nx.
2. Once the site has its domain, add it in Vercel and set the **`SITE_URL`** environment variable to it (for example `https://opencook.app`). Canonical URLs, the sitemap and `llms.txt` use it. Until then, the site uses Vercel's production URL.
3. Submit `https://<domain>/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
