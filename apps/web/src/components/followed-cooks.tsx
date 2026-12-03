import type { CookMatch, RemoteCook } from '@opencook/schemas';
import { Link } from 'react-router-dom';
import { Icon } from '@opencook/ui';
import { CookRow } from './find-cooks';

export type FollowedCook =
  { kind: 'here'; cook: CookMatch } | { kind: 'elsewhere'; cook: RemoteCook };

/** Cooks here, newest follow first, then cooks on other servers. */
export function followedCooks(
  here: CookMatch[],
  elsewhere: RemoteCook[],
): FollowedCook[] {
  return [
    ...here.map((cook) => ({ kind: 'here' as const, cook })),
    ...elsewhere.map((cook) => ({ kind: 'elsewhere' as const, cook })),
  ];
}

/** Each cook a tap from their profile, with how many public recipes they have. */
export function FollowedCooksList({ cooks }: { cooks: FollowedCook[] }) {
  return (
    <ul aria-label="Cooks you follow" className="divide-y divide-border">
      {cooks.map((c) =>
        c.kind === 'here' ? (
          <li key={c.cook.id}>
            <Link
              to={`/cooks/${c.cook.id}`}
              className="flex min-h-14 items-center gap-3 px-4 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {c.cook.name}
                </span>
                <span className="block truncate text-sm text-muted">
                  {c.cook.publicRecipes} public{' '}
                  {c.cook.publicRecipes === 1 ? 'recipe' : 'recipes'}
                </span>
              </span>
              <Icon
                name="chevron"
                className="h-5 w-5 shrink-0 -rotate-90 text-muted"
              />
            </Link>
          </li>
        ) : (
          <li key={c.cook.uri} className="px-4">
            <CookRow cook={c.cook} />
          </li>
        ),
      )}
    </ul>
  );
}

/** Whether a followed cook matches what was typed into the filter. */
export function matchesFilter(c: FollowedCook, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = [c.cook.name, c.kind === 'here' ? c.cook.username : c.cook.handle]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}
