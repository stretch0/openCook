// Checks the built site for the things search engines and AI assistants rely
// on: every page has a title, description, canonical URL and one h1; its
// structured data parses; internal links resolve; robots, sitemap and
// llms.txt exist and agree.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const problems = [];
const fail = (file, msg) =>
  problems.push(`${relative(dist, file) || file}: ${msg}`);

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(dist);
const html = files.filter((f) => f.endsWith('.html'));

const resolves = (href) => {
  const path = decodeURI(href.split('#')[0].split('?')[0]);
  if (path === '') return true;
  const p = join(dist, path);
  return (
    existsSync(p) && (statSync(p).isFile() || existsSync(join(p, 'index.html')))
  );
};

for (const file of html) {
  const s = readFileSync(file, 'utf8');
  const is404 = file.endsWith('404.html');
  const one = (re) => s.match(re)?.[1];
  const title = one(/<title>([^<]*)<\/title>/);
  if (!title) fail(file, 'no <title>');
  else if (title.length > 70)
    fail(file, `title is ${title.length} characters (keep it under 70)`);
  const desc = one(/<meta name="description" content="([^"]*)"/);
  if (!desc) fail(file, 'no meta description');
  else if (desc.length < 70 || desc.length > 170)
    fail(file, `description is ${desc.length} characters (aim for 70–170)`);
  if (!is404 && !/<link rel="canonical" href="https?:\/\/[^"]+\/"/.test(s))
    fail(file, 'no absolute canonical URL ending in /');
  const h1s = s.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) fail(file, `${h1s} h1 elements (want 1)`);
  if (!/<html lang="en"/.test(s)) fail(file, 'no lang on <html>');
  for (const m of s.matchAll(
    /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    try {
      const data = JSON.parse(m[1]);
      if (data['@context'] !== 'https://schema.org' || !data['@type'])
        fail(file, 'JSON-LD without @context or @type');
    } catch (e) {
      fail(file, `JSON-LD does not parse: ${e.message}`);
    }
  }
  for (const m of s.matchAll(/<img\b[^>]*>/g))
    if (!/\balt="/.test(m[0]))
      fail(file, `image without alt: ${m[0].slice(0, 80)}`);
  for (const m of s.matchAll(/\shref="(\/[^"]*)"/g))
    if (!resolves(m[1])) fail(file, `broken internal link ${m[1]}`);
}

for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt']) {
  if (!existsSync(join(dist, f))) fail(f, 'missing');
}
const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => new URL(m[1]).pathname,
);
for (const p of locs)
  if (!resolves(p)) fail('sitemap.xml', `lists ${p}, which was not built`);
const pagesBuilt = html
  .filter((f) => !f.endsWith('404.html'))
  .map((f) => '/' + relative(dist, f).replace(/index\.html$/, ''));
for (const p of pagesBuilt)
  if (!locs.includes(p)) fail('sitemap.xml', `does not list ${p}`);
if (
  !/^Sitemap: https?:\/\/.+\/sitemap\.xml$/m.test(
    readFileSync(join(dist, 'robots.txt'), 'utf8'),
  )
)
  fail('robots.txt', 'no Sitemap line');
const llms = readFileSync(join(dist, 'llms.txt'), 'utf8');
if (!/^# openCook\n\n> /.test(llms))
  fail('llms.txt', 'must start with "# openCook" and a > summary');

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(
  `site check passed: ${html.length} pages, ${locs.length} in the sitemap`,
);
