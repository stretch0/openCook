import {
  displayAmount,
  ingredientLine,
  scaleStep,
  scaleStepText,
  servingsFactor,
} from '@opencook/domain';
import type { Db } from '@opencook/db';
import type { Recipe } from '@opencook/schemas';
import { type Viewer, getRecipe } from './recipes.js';

/**
 * Recipe pages anyone can open, signed in or not: for recipes marked
 * "anyone with the link" (unlisted) or public. Rendered on the server, so
 * they load fast, show a preview when the link is pasted into a chat, and
 * carry schema.org JSON-LD, so any recipe app (another openCook included)
 * can import them by link.
 */

/** Nobody in particular: sees only unlisted and public recipes. */
const ANYONE: Viewer = { userId: '', householdId: '' };

export function sharedRecipe(db: Db, id: string): Recipe {
  return getRecipe(db, ANYONE, id);
}

export function shareUrl(origin: string, id: string) {
  return `${origin}/recipes/${id}`;
}

export const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );

/** One line about a recipe, for search results and link previews. */
export function recipeSummary(recipe: Recipe) {
  return (
    recipe.description?.slice(0, 200) ??
    `A recipe by ${recipe.owner.name}, for ${recipe.servings}.`
  );
}

const iso = (minutes: number | null) => (minutes ? `PT${minutes}M` : undefined);

const minutesText = (m: number) =>
  m < 60
    ? `${m} min`
    : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;

/** Splits a list into runs that share a section heading. */
function bySection<T extends { section: string | null }>(items: T[]) {
  const groups: { section: string | null; items: T[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.section === item.section) last.items.push(item);
    else groups.push({ section: item.section, items: [item] });
  }
  return groups;
}

/** schema.org Recipe, the format recipe apps and search engines read. */
export function recipeJsonLd(recipe: Recipe, origin: string) {
  const stepText = (text: string) =>
    scaleStepText(text, 1, { ingredients: recipe.ingredients });
  const url = shareUrl(origin, recipe.id);
  const groups = bySection(recipe.steps);
  const total = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.title,
    description: recipe.description ?? undefined,
    url,
    image: recipe.imageUrl ? [`${origin}${recipe.imageUrl}`] : undefined,
    author: { '@type': 'Person', name: recipe.owner.name },
    datePublished: recipe.createdAt,
    dateModified: recipe.updatedAt,
    recipeYield: String(recipe.servings),
    prepTime: iso(recipe.prepMinutes),
    cookTime: iso(recipe.cookMinutes),
    totalTime: iso(total || null),
    recipeCuisine: recipe.cuisine ?? undefined,
    keywords: recipe.tags.length ? recipe.tags.join(', ') : undefined,
    isBasedOn: recipe.sourceUrl ?? undefined,
    recipeIngredient: recipe.ingredients.map((i) => ingredientLine(i)),
    recipeInstructions:
      groups.length > 1 || groups[0]?.section
        ? groups.map((g) => ({
            '@type': 'HowToSection',
            name: g.section ?? 'Method',
            itemListElement: g.items.map((s) => ({
              '@type': 'HowToStep',
              text: stepText(s.text),
            })),
          }))
        : recipe.steps.map((s) => ({
            '@type': 'HowToStep',
            text: stepText(s.text),
          })),
  };
}

/** JSON inside <script> must not be able to close the tag. */
export const scriptJson = (data: unknown) =>
  JSON.stringify(data).replace(/</g, '\\u003c');

export function renderRecipePage(
  recipe: Recipe,
  {
    origin,
    instanceName,
    servings: wanted,
  }: { origin: string; instanceName: string; servings?: number },
): string {
  const servings =
    wanted && wanted >= 1 && wanted <= 100
      ? Math.round(wanted)
      : recipe.servings;
  const factor = servingsFactor(recipe.servings, servings);
  const url = shareUrl(origin, recipe.id);
  const image = recipe.imageUrl ? `${origin}${recipe.imageUrl}` : null;
  const summary = recipeSummary(recipe);
  const meta = [
    recipe.prepMinutes ? `Prep ${minutesText(recipe.prepMinutes)}` : null,
    recipe.cookMinutes ? `Cook ${minutesText(recipe.cookMinutes)}` : null,
    recipe.cuisine ? esc(recipe.cuisine) : null,
    `by ${esc(recipe.owner.name)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const servingsLink = (n: number) =>
    n === recipe.servings
      ? `/recipes/${recipe.id}`
      : `/recipes/${recipe.id}?servings=${n}`;

  const ingredients = bySection(recipe.ingredients)
    .map(
      (g) =>
        `${g.section ? `<h3>${esc(g.section)}</h3>` : ''}<ul class="ingredients">${g.items
          .map((i) => {
            const amount = displayAmount(i, factor);
            const rest = [
              esc(i.name),
              i.note ? ` (${esc(i.note)})` : '',
              i.preparation ? `, ${esc(i.preparation)}` : '',
              i.scaling === 'to_taste' && !amount ? ', to taste' : '',
              i.optional ? ' <span class="muted">(optional)</span>' : '',
            ].join('');
            return `<li>${amount ? `<b>${esc(amount)}</b> ` : ''}${rest}</li>`;
          })
          .join('')}</ul>`,
    )
    .join('');

  const steps = bySection(recipe.steps)
    .map(
      (g) =>
        `${g.section ? `<h3>${esc(g.section)}</h3>` : ''}<ol class="steps">${g.items
          .map(
            (s) =>
              `<li>${scaleStep(s.text, factor, {
                ingredients: recipe.ingredients,
              })
                .map((seg) =>
                  seg.amount ? `<b>${esc(seg.text)}</b>` : esc(seg.text),
                )
                .join('')}</li>`,
          )
          .join('')}</ol>`,
    )
    .join('');

  const credit = recipe.imageCredit
    ? `<p class="credit">Photo: ${
        recipe.imageCredit.url
          ? `<a href="${esc(recipe.imageCredit.url)}" rel="noopener">${esc(recipe.imageCredit.name)}</a>`
          : esc(recipe.imageCredit.name)
      } on <a href="${esc(recipe.imageCredit.sourceUrl ?? 'https://www.pexels.com')}" rel="noopener">Pexels</a></p>`
    : '';

  const source = recipe.sourceUrl
    ? `<p class="muted">Adapted from <a href="${esc(recipe.sourceUrl)}" rel="noopener nofollow">${esc(
        recipe.sourceName ?? hostOf(recipe.sourceUrl),
      )}</a></p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(recipe.title)} · ${esc(instanceName)}</title>
<meta name="description" content="${esc(summary)}">
${recipe.visibility === 'public' ? '' : '<meta name="robots" content="noindex">\n'}<link rel="canonical" href="${esc(url)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#3e6b4e">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${esc(instanceName)}">
<meta property="og:title" content="${esc(recipe.title)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:url" content="${esc(url)}">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<script type="application/ld+json">${scriptJson(recipeJsonLd(recipe, origin))}</script>
<style>${STYLE}</style>
</head>
<body>
<header class="bar"><a href="/" class="brand"><img src="/favicon.svg" alt="" width="28" height="28"> ${esc(instanceName)}</a></header>
<main>
${image ? `<img class="hero" src="${esc(recipe.imageUrl as string)}" alt="">${credit}` : ''}
<h1>${esc(recipe.title)}</h1>
<p class="muted">${meta}</p>
${source}
${recipe.description ? `<p class="description">${esc(recipe.description)}</p>` : ''}
<section>
<div class="row"><h2>Ingredients</h2>
<nav class="servings" aria-label="Servings">${
    servings > 1
      ? `<a href="${servingsLink(servings - 1)}" aria-label="Fewer servings">−</a>`
      : '<span></span>'
  }<span>Serves <b>${servings}</b></span><a href="${servingsLink(servings + 1)}" aria-label="More servings">+</a></nav></div>
${ingredients}
</section>
<section>
<h2>Method</h2>
${steps}
</section>
<footer>
<a class="button" href="/login?next=${encodeURIComponent(`/recipes/${recipe.id}`)}">Sign in to save it</a>
<p class="muted">Shared from <a href="/">${esc(instanceName)}</a>, a self-hosted recipe book made with <a href="https://github.com/stretch0/openCook" rel="noopener">openCook</a>. Any recipe app can import this page by its link.</p>
</footer>
</main>
</body>
</html>`;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function renderNotFound(instanceName: string, path = '/'): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Recipe not found · ${esc(instanceName)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>${STYLE}</style></head>
<body><header class="bar"><a href="/" class="brand"><img src="/favicon.svg" alt="" width="28" height="28"> ${esc(instanceName)}</a></header>
<main><h1>Recipe not found</h1><p class="muted">This recipe doesn't exist, or its owner hasn't shared it.</p>
<footer><a class="button" href="/login?next=${encodeURIComponent(path)}">Sign in</a></footer></main></body></html>`;
}

/** The app's look (Herb garden), without its JavaScript. */
export const STYLE = `
:root{--bg:#f5f0e6;--card:#fff;--ink:#232a24;--muted:#7e7766;--line:#ded5c2;--brand:#3e6b4e;--brand-ink:#fff;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#1a1f1b;--card:#232a24;--ink:#ece5d6;--muted:#a39a85;--line:#2e332d;--brand:#6fa383;--brand-ink:#1a1f1b}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--brand)}
.bar{border-bottom:1px solid var(--line);padding:10px 16px}
.brand{display:inline-flex;align-items:center;gap:8px;color:var(--ink);font-weight:600;text-decoration:none}
.brand img{border-radius:7px}
main{max-width:680px;margin:0 auto;padding:16px 16px 48px}
h1,h2,h3{font-family:"Fraunces Variable",Fraunces,Georgia,"Times New Roman",serif;line-height:1.2;letter-spacing:-.01em}
h1{font-size:2rem;margin:.6em 0 .2em}
h2{font-size:1.35rem;margin:0}
h3{font-size:.8rem;font-family:inherit;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:1.2em 0 .4em}
.muted{color:var(--muted);font-size:.9rem;margin:.2em 0}
.description{white-space:pre-line}
.hero{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:18px}
.credit{text-align:right;color:var(--muted);font-size:.75rem;margin:.3em 0 0}
section{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:20px 0}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:.5em}
.servings{display:flex;align-items:center;gap:4px;border:1px solid var(--line);border-radius:999px;padding:2px}
.servings a,.servings>span:first-child:empty{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:999px;text-decoration:none;font-size:1.2rem}
.servings>span{padding:0 6px;font-size:.95rem}
ul.ingredients{list-style:none;padding:0;margin:0}
ul.ingredients li{padding:8px 0;border-bottom:1px solid var(--line)}
ul.ingredients li:last-child{border-bottom:0}
ol.steps{padding-left:1.4em;margin:.5em 0 0}
ol.steps li{margin:0 0 .9em;padding-left:.3em}
.button{display:inline-block;background:var(--brand);color:var(--brand-ink);padding:10px 18px;border-radius:12px;text-decoration:none;font-weight:600}
footer{text-align:center;margin-top:28px}
footer .muted{margin-top:14px}
@media print{.bar,.servings,footer .button{display:none}section{border:0;padding:0}body{background:#fff;color:#000}}
`;
