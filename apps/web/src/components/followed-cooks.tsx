import type { CookMatch, RemoteCook } from '@opencook/schemas';
import { Link } from 'react-router-dom';
import { Icon } from '@opencook/ui';
import { useRemoteFollowing } from '../lib/remote';
import { useFollowing, useMyCooks } from '../lib/social';
import { CookRow, LocalCookRow } from './find-cooks';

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

/** Whether a name or handle has every word typed into a filter. */
export function matches(texts: (string | null | undefined)[], q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Whether a followed cook matches what was typed into the filter. */
export function matchesFilter(c: FollowedCook, q: string) {
  return matches(
    [c.cook.name, c.kind === 'here' ? c.cook.username : c.cook.handle],
    q,
  );
}

export type Follower =
  | {
      kind: 'here';
      cook: {
        id: string;
        name: string;
        bio: string | null;
        followedByMe: boolean;
      };
    }
  | { kind: 'elsewhere'; cook: RemoteCook };

/**
 * Who follows you, newest first, and whether you follow each of them back.
 * Only you can see this.
 */
export function useFollowers() {
  const followers = useMyCooks('followers');
  const here = useFollowing();
  const elsewhere = useRemoteFollowing();
  const followingHere = new Set((here.data ?? []).map((c) => c.id));
  const followingElsewhere = new Map(
    (elsewhere.data ?? []).map((c) => [c.uri, c.status]),
  );
  const data = (followers.data ?? []).map((c): Follower =>
    c.remote
      ? {
          kind: 'elsewhere',
          cook: {
            uri: c.id,
            name: c.name,
            handle: c.remote.handle,
            url: c.remote.url,
            summary: null,
            status: followingElsewhere.get(c.id) ?? null,
          },
        }
      : {
          kind: 'here',
          cook: { ...c, followedByMe: followingHere.has(c.id) },
        },
  );
  return {
    data,
    isPending: followers.isPending || here.isPending || elsewhere.isPending,
  };
}

export const followerMatches = (f: Follower, q: string) =>
  matches([f.cook.name, f.kind === 'elsewhere' ? f.cook.handle : null], q);

/** Your followers, each with a button to follow them back. */
export function FollowersList({ followers }: { followers: Follower[] }) {
  return (
    <ul aria-label="Your followers" className="divide-y divide-border">
      {followers.map((f) => (
        <li key={f.kind === 'here' ? f.cook.id : f.cook.uri} className="px-4">
          {f.kind === 'here' ? (
            <LocalCookRow
              cook={f.cook}
              detail={f.cook.bio ?? ''}
              followLabel="Follow back"
            />
          ) : (
            <CookRow cook={f.cook} />
          )}
        </li>
      ))}
    </ul>
  );
}
