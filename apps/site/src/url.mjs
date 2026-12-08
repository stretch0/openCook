/**
 * The site's public address, for canonical links, the sitemap, Open Graph and
 * structured data. Set SITE_URL once the site has its domain; until then, on
 * Vercel, the project's production domain is used.
 */
export function siteUrl() {
  const explicit = process.env.SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return 'http://localhost:4321';
}
