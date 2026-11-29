import { recipeFromNode } from '../jsonld.js';
import {
  type ImportItem,
  cut,
  finish,
  hostOf,
  ingredientsFrom,
  servingsOf,
  stepsFrom,
  tagsFrom,
  webUrl,
} from './fit.js';

type Node = Parameters<typeof recipeFromNode>[0];

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function isRecipe(o: Record<string, unknown>) {
  const t = o['@type'];
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'));
}

/**
 * Every schema.org Recipe in a JSON value: on its own, in an array, in
 * @graph, or in an ItemList. Stops after `max`, and doesn't follow nesting
 * deeper than a few levels.
 */
export function findRecipeNodes(value: unknown, max: number): Node[] {
  const found: Node[] = [];
  const walk = (v: unknown, depth: number) => {
    if (found.length >= max || depth > 6) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
    } else if (isObject(v)) {
      if (isRecipe(v)) {
        found.push(v as Node);
        return;
      }
      for (const key of ['@graph', 'mainEntity', 'itemListElement', 'item']) {
        if (key in v) walk(v[key], depth + 1);
      }
    }
  };
  walk(value, 0);
  return found;
}

function pageUrl(node: Node): string | null {
  const page = node['mainEntityOfPage'];
  return (
    webUrl(node['url']) ??
    webUrl(page) ??
    (isObject(page) ? webUrl(page['@id'] ?? page['url']) : null)
  );
}

export function schemaOrgRecipe(node: Node, label: string): ImportItem {
  const r = recipeFromNode(node);
  const title = cut(r.title, 200) ?? label;
  const sourceUrl = pageUrl(node);
  return finish(
    title,
    {
      title,
      description: cut(r.description, 5000),
      servings: servingsOf(r.servings),
      prepMinutes: r.prepMinutes,
      cookMinutes: r.cookMinutes,
      cuisine: cut(r.cuisine, 100),
      tags: tagsFrom(r.tags),
      sourceUrl,
      sourceName: cut(r.author, 200) ?? hostOf(sourceUrl),
      imageUrl: webUrl(r.imageUrl),
      ingredients: ingredientsFrom(r.ingredients.map((text) => ({ text }))),
      steps: stepsFrom(r.steps.map((text) => ({ text }))),
    },
    { note: null, cooked: [], photo: null, createdAt: null },
  );
}
