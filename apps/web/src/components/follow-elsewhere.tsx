import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import type { RemoteCook } from '@opencook/schemas';
import { ApiError } from '../lib/api';
import {
  useFollowRemote,
  useLookupCook,
  useRemoteFollowing,
} from '../lib/remote';
import { FormError } from './auth-card';

/**
 * Follow a cook on another openCook server (or anywhere on the fediverse)
 * by their handle, and see who you follow there.
 */
export function FollowElsewhere() {
  const [ref, setRef] = useState('');
  const lookup = useLookupCook();
  const following = useRemoteFollowing();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (ref.trim()) lookup.mutate(ref.trim());
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Cooks on other servers</h2>
      <form onSubmit={onSubmit} className="flex gap-2">
        <input
          className="input flex-1"
          aria-label="Their handle"
          placeholder="@name@their-server"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <button className="btn-secondary" disabled={lookup.isPending}>
          {lookup.isPending ? 'Finding…' : 'Find'}
        </button>
      </form>
      <FormError
        message={lookup.error instanceof Error ? lookup.error.message : null}
      />
      {lookup.data && <CookRow cook={lookup.data} />}
      {following.data && following.data.length > 0 && (
        <ul className="divide-y divide-stone-200 dark:divide-stone-800">
          {following.data
            .filter((c) => c.uri !== lookup.data?.uri)
            .map((c) => (
              <li key={c.uri}>
                <CookRow cook={c} />
              </li>
            ))}
        </ul>
      )}
    </section>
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
          <span className="block truncate text-sm text-stone-500">
            {cook.handle ?? new URL(cook.uri).host}
          </span>
        </div>
        <button
          type="button"
          className={status ? 'btn-secondary' : 'btn-primary'}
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
        </button>
      </div>
      {cook.summary && (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          {cook.summary}
        </p>
      )}
      {status === 'pending' && (
        <p className="text-sm text-stone-500">
          Waiting for their server to say yes.
        </p>
      )}
      {needsFediverse ? (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          To follow someone on another server, you need a name there too.{' '}
          <Link to="/settings" className="text-brand-600 underline">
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
