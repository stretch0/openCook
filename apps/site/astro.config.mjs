import { defineConfig } from 'astro/config';
import { siteUrl } from './src/url.mjs';

// The landing site at the project's own domain: static HTML, no JavaScript.
// The address comes from SITE_URL or, on Vercel, the production domain, so
// canonical links, the sitemap and structured data follow the domain.
export default defineConfig({
  site: siteUrl(),
  trailingSlash: 'always',
  build: { format: 'directory' },
  compressHTML: true,
  // Screenshots live in docs/images, shared with the README.
  vite: { server: { fs: { allow: ['../..'] } } },
});
