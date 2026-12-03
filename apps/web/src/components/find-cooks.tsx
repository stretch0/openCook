import { type FormEvent, useDeferredValue, useState } from 'react';
import { Link } from 'react-router-dom';
import type { RemoteCook } from '@opencook/schemas';
import { ApiError } from '../lib/api';
import {
  useFollowRemote,
  useLookupCook,
  useRemoteFollowing,
} from '../lib/remote';
import { useFindCooks, useFollow, useMyCooks } from '../lib/social';
import { FormError } from './auth-card';
import { Button, buttonClass, cardClass, cx, Input } from '@opencook/ui';

/** A handle or URL for someone on another server, not this one. */
function elsewhere(ref: string) {
  if (/^https?:\/\//i.test(ref)) return true;
  const handle = ref.match(/^@?[^@\s]+@([^@\s]+)$/);
  return !!handle && handle[1].toLowerCase() !== window.location.host;
}

/**
 * Find cooks to follow: by name on this server as you type, or by handle
 * (@name@their-server) on another openCook server or anywhere on the
 * fediverse. With nothing typed, everyone you follow, here and elsewhere,
 * so you can see it worked even before they've shared a recipe.
 */
export function FindCooks() {
  const [ref, setRef] = useState('');
  const text = ref.trim();
  const remote = elsewhere(text);
  const query = useDeferredValue(remote ? '' : text);
  const here = useFindCooks(query);
  const lookup = useLookupCook();
  const following = useRemoteFollowing();
  const followingHere = useMyCooks('following');
  const elsewhereList = (following.data ?? []).filter(
    (c) => c.uri !== lookup.data?.uri,
  );
  const hereList = followingHere.data ?? [];

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (remote) lookup.mutate(text);
  };

  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Find cooks</h2>
      <form onSubmit={onSubmit} className="flex gap-2">
        <Input
          type="search"
          className="flex-1"
          aria-label="Name or handle"
          placeholder="Name, or @name@their-server"
          value={ref}
          onChange={(e) => {
            setRef(e.target.value);
            lookup.reset();
          }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        {remote && (
          <Button type="submit" variant="secondary" disabled={lookup.isPending}>
            {lookup.isPending ? 'Finding…' : 'Find'}
          </Button>
        )}
      </form>
      {remote ? (
        <>
          <FormError
            message={
              lookup.error instanceof Error ? lookup.error.message : null
            }
          />
          {lookup.data && <CookRow cook={lookup.data} />}
        </>
      ) : query ? (
        here.data?.length ? (
          <ul aria-label="Cooks here" className="divide-y divide-border">
            {here.data.map((c) => (
              <li key={c.id}>
                <LocalCookRow
                  cook={c}
                  detail={[
                    c.username && `@${c.username}`,
                    recipeCount(c.publicRecipes),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
              </li>
            ))}
          </ul>
        ) : here.data ? (
          <p className="text-sm text-muted">
            No one here called “{query}”. Someone on another server? Type their
            handle, like @name@their-server.
          </p>
        ) : null
      ) : hereList.length + elsewhereList.length === 0 ? (
        <p className="text-sm text-muted">
          Search for someone here by name, or type the handle of someone on
          another server.
        </p>
      ) : null}
      {/* While searching, the results say who you follow. */}
      {!text && hereList.length + elsewhereList.length > 0 && (
        <>
          <h3 className="pt-2 text-sm font-medium text-muted">You follow</h3>
          <ul aria-label="You follow" className="divide-y divide-border">
            {hereList.map((c) => (
              <li key={c.id}>
                <LocalCookRow
                  cook={{ ...c, followedByMe: true }}
                  detail={c.bio ?? ''}
                />
              </li>
            ))}
            {elsewhereList.map((c) => (
              <li key={c.uri}>
                <CookRow cook={c} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const recipeCount = (n: number) =>
  `${n} public ${n === 1 ? 'recipe' : 'recipes'}`;

/** A cook on this server, with a Follow button that works in place. */
function LocalCookRow({
  cook,
  detail,
}: {
  cook: { id: string; name: string; followedByMe: boolean };
  detail: string;
}) {
  const follow = useFollow(cook.id);
  const [following, setFollowing] = useState(cook.followedByMe);
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <Link
          to={`/cooks/${cook.id}`}
          className="block truncate font-medium hover:underline"
        >
          {cook.name}
        </Link>
        {detail && (
          <span className="block truncate text-sm text-muted">{detail}</span>
        )}
      </div>
      <Button
        variant={following ? 'secondary' : 'primary'}
        aria-label={`${following ? 'Unfollow' : 'Follow'} ${cook.name}`}
        disabled={follow.isPending}
        onClick={() =>
          follow.mutate(!following, {
            onSuccess: (s) => setFollowing(s.followedByMe),
          })
        }
      >
        {following ? 'Following' : 'Follow'}
      </Button>
    </div>
  );
}

function CookRow({ cook }: { cook: RemoteCook }) {
  const follow = useFollowRemote();
  const [status, setStatus] = useState(cook.status);
  const needsFediverse =
    follow.error instanceof ApiError && follow.error.status === 409;
  return (
    <div className="space-y-1 py-2">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <a
            href={cook.url ?? cook.uri}
            target="_blank"
            rel="noreferrer noopener"
            className="block truncate font-medium hover:underline"
          >
            {cook.name}
          </a>
          <span className="block truncate text-sm text-muted">
            {cook.handle ?? new URL(cook.uri).host}
          </span>
        </div>
        <Button
          variant={status ? 'secondary' : 'primary'}
          disabled={follow.isPending}
          onClick={() =>
            follow.mutate(
              { uri: cook.uri, follow: !status },
              { onSuccess: (c) => setStatus(c?.status ?? null) },
            )
          }
        >
          {status === 'accepted'
            ? 'Following'
            : status === 'pending'
              ? 'Asked'
              : 'Follow'}
        </Button>
      </div>
      {cook.summary && <p className="text-sm text-muted">{cook.summary}</p>}
      {status === 'pending' && (
        <p className="text-sm text-muted">
          Waiting for their server to say yes.
        </p>
      )}
      {needsFediverse ? (
        <p className="text-sm text-muted">
          To follow someone on another server, you need a name there too.{' '}
          <Link
            to="/settings"
            className={cx(buttonClass({ variant: 'link' }), 'underline')}
          >
            Turn on Fediverse in Settings
          </Link>
          .
        </p>
      ) : (
        <FormError
          message={follow.error instanceof Error ? follow.error.message : null}
        />
      )}
    </div>
  );
}
