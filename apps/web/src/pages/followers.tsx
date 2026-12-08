import { useState } from 'react';
import { cardClass, cx, Input } from '@opencook/ui';
import { BackLink } from '../components/back-link';
import {
  FollowersList,
  followerMatches,
  useFollowers,
} from '../components/followed-cooks';

/** Everyone who follows you, with a filter, and a way to follow them back. */
export function FollowersPage() {
  const followers = useFollowers();
  const [q, setQ] = useState('');
  const all = followers.data;
  const shown = q.trim() ? all.filter((f) => followerMatches(f, q)) : all;
  return (
    <>
      <BackLink to="/discover?tab=people">People</BackLink>
      <h1 className="text-2xl font-semibold">Your followers</h1>
      <p className="text-sm text-muted">Only you can see this list.</p>
      {followers.isPending ? (
        <p className="text-muted">Loading…</p>
      ) : all.length ? (
        <>
          <Input
            type="search"
            placeholder={`Filter ${all.length} followers`}
            aria-label="Filter your followers"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {shown.length ? (
            <section className={cx(cardClass('none'), 'p-0')}>
              <FollowersList followers={shown} />
            </section>
          ) : (
            <p className="text-muted">
              None of your followers match “{q.trim()}”.
            </p>
          )}
        </>
      ) : (
        <p className="text-muted">
          Nobody follows you yet. When you share public recipes, people can find
          you.
        </p>
      )}
    </>
  );
}
