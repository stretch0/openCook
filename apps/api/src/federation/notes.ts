import type { Context } from '@fedify/fedify';
import {
  Create,
  Delete,
  Hashtag,
  Image,
  Note,
  PUBLIC_COLLECTION,
  Tombstone,
  Update,
} from '@fedify/fedify/vocab';
import { Temporal } from 'temporal-polyfill';
import type { Recipe } from '@opencook/schemas';
import { shareUrl } from '../services/public-page.js';

/**
 * A recipe as a fediverse post: Mastodon shows a Note's HTML, picture and
 * hashtags, so the post carries the title, description, timings and tags,
 * with the full recipe one tap away on its shared page (which has schema.org
 * JSON-LD, so other openCook servers can import it).
 */

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );

const minutes = (m: number) =>
  m < 60
    ? `${m} min`
    : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;

/** "one-pot" → "OnePot": hashtags are letters and digits only. */
export function hashtagName(tag: string): string | null {
  const name = tag
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1)))
    .join('');
  return name ? name.slice(0, 50) : null;
}

const instant = (iso: string) =>
  Temporal.Instant.fromEpochMilliseconds(Date.parse(iso));

export function recipeNoteUri(ctx: Context<void>, recipeId: string) {
  return ctx.getObjectUri(Note, { id: recipeId });
}

export function recipeNote(
  ctx: Context<void>,
  recipe: Recipe,
  ownerId: string,
): Note {
  const origin = ctx.canonicalOrigin;
  const page = shareUrl(origin, recipe.id);
  const total = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  const facts = [
    `Serves ${recipe.servings}`,
    total ? minutes(total) : null,
    recipe.cuisine ? esc(recipe.cuisine) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const tags = recipe.tags
    .map((t) => ({ tag: t, name: hashtagName(t) }))
    .filter((t): t is { tag: string; name: string } => !!t.name);
  const tagHref = (name: string) =>
    new URL(`/?tag=${encodeURIComponent(name.toLowerCase())}`, origin);
  const content = [
    `<p><strong>${esc(recipe.title)}</strong></p>`,
    recipe.description
      ? `<p>${esc(recipe.description).replace(/\n+/g, '<br>')}</p>`
      : '',
    `<p>${facts}</p>`,
    `<p><a href="${esc(page)}">${esc(page)}</a></p>`,
    tags.length
      ? `<p>${tags
          .map(
            (t) =>
              `<a href="${esc(tagHref(t.name).href)}" class="mention hashtag" rel="tag">#<span>${esc(t.name)}</span></a>`,
          )
          .join(' ')}</p>`
      : '',
  ].join('');

  return new Note({
    id: recipeNoteUri(ctx, recipe.id),
    attribution: ctx.getActorUri(ownerId),
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(ownerId),
    content,
    url: new URL(page),
    published: instant(recipe.createdAt),
    updated: recipe.revision > 1 ? instant(recipe.updatedAt) : null,
    attachments: recipe.imageUrl
      ? [
          new Image({
            url: new URL(recipe.imageUrl, origin),
            mediaType: 'image/webp',
            name: recipe.title,
          }),
        ]
      : [],
    tags: tags.map(
      (t) => new Hashtag({ name: `#${t.name}`, href: tagHref(t.name) }),
    ),
  });
}

export function recipeCreate(
  ctx: Context<void>,
  recipe: Recipe,
  ownerId: string,
): Create {
  const note = recipeNote(ctx, recipe, ownerId);
  return new Create({
    id: new URL(`${note.id?.href}#create`),
    actor: ctx.getActorUri(ownerId),
    object: note,
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(ownerId),
    published: note.published,
  });
}

export function recipeUpdate(
  ctx: Context<void>,
  recipe: Recipe,
  ownerId: string,
): Update {
  const note = recipeNote(ctx, recipe, ownerId);
  return new Update({
    // Each edit is its own activity.
    id: new URL(`${note.id?.href}#update-${Date.now()}`),
    actor: ctx.getActorUri(ownerId),
    object: note,
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(ownerId),
    updated: Temporal.Now.instant(),
  });
}

export function recipeDelete(
  ctx: Context<void>,
  recipeId: string,
  ownerId: string,
): Delete {
  const id = recipeNoteUri(ctx, recipeId);
  return new Delete({
    id: new URL(`${id.href}#delete-${Date.now()}`),
    actor: ctx.getActorUri(ownerId),
    object: new Tombstone({ id }),
    to: PUBLIC_COLLECTION,
    cc: ctx.getFollowersUri(ownerId),
  });
}
