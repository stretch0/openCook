import { useState } from 'react';
import { cardClass, cx, Input } from '@opencook/ui';
import { BackLink } from '../components/back-link';
import {
  FollowedCooksList,
  followedCooks,
  matchesFilter,
} from '../components/followed-cooks';
import { useRemoteFollowing } from '../lib/remote';
import { useFollowing } from '../lib/social';

/** Everyone you follow, with a filter for when the list gets long. */
export function FollowingPage() {
  const here = useFollowing();
  const elsewhere = useRemoteFollowing();
  const [q, setQ] = useState('');
  const all = followedCooks(here.data ?? [], elsewhere.data ?? []);
  const shown = q.trim() ? all.filter((c) => matchesFilter(c, q)) : all;
  return (
    <>
      <BackLink to="/discover?tab=following">Discover</BackLink>
      <h1 className="text-2xl font-semibold">Cooks you follow</h1>
      {here.isPending || elsewhere.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : all.length ? (
        <>
          <Input
            type="search"
            placeholder={`Filter ${all.length} cooks`}
            aria-label="Filter the cooks you follow"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {shown.length ? (
            <section className={cx(cardClass('none'), 'p-0')}>
              <FollowedCooksList cooks={shown} />
            </section>
          ) : (
            <p className="text-muted">
              Nobody you follow matches “{q.trim()}”.
            </p>
          )}
        </>
      ) : (
        <p className="text-muted">
          You don't follow anyone yet. Find cooks on the Discover page.
        </p>
      )}
    </>
  );
}
