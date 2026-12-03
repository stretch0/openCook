import { esc } from './public-page.js';

/** What a chat app or social site shows for a link to one of our pages. */
export type LinkPreview = {
  title: string;
  description: string;
  /** Absolute URL of a 1200 × 630 picture. */
  image: string;
  url: string;
};

/**
 * The app's HTML with its title, description and Open Graph tags set, so a
 * pasted link previews as what it is (the app, or an invite) rather than
 * every link looking the same.
 */
export function withLinkPreview(html: string, p: LinkPreview): string {
  const tags = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="openCook" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:image" content="${esc(p.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:url" content="${esc(p.url)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ');
  return html
    .replace(/<title>[^<]*<\/title>\s*/i, '')
    .replace(/<meta\s+name="description"[^>]*>\s*/i, '')
    .replace(/<meta\s+(property="og:|name="twitter:)[^>]*>\s*/gi, '')
    .replace(/(<meta charset="[^"]*"\s*\/?>)/i, `$1\n    ${tags}`);
}

/** The app itself: "openCook · Your self-hosted recipe book". */
export function appPreview(origin: string, path = '/'): LinkPreview {
  return {
    title: 'openCook',
    description:
      'Your self-hosted recipe book: recipes that scale, a shared shopping list and a meal plan.',
    image: `${origin}/og-app.png`,
    url: `${origin}${path}`,
  };
}

/**
 * A household invite: says who's asking and what joining shares, with its
 * own picture, so it doesn't look like a link to the app.
 */
export function invitePreview(
  origin: string,
  code: string,
  invite: { householdName: string; invitedBy: string | null } | null,
): LinkPreview {
  const base = {
    image: `${origin}/og-invite.png`,
    url: `${origin}/join/${encodeURIComponent(code)}`,
  };
  if (!invite) {
    return {
      ...base,
      title: 'openCook invite',
      description:
        'This invite has expired or was already used. Ask for a new link.',
    };
  }
  return {
    ...base,
    title: invite.invitedBy
      ? `${invite.invitedBy} invited you to share their shopping list`
      : "You're invited to share a shopping list",
    description: `Join ${invite.householdName} on openCook to share the shopping list, meal plan and pantry, live. The link works once, for 7 days.`,
  };
}
