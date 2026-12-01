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
import { Button, buttonClass, cardClass, cx, Input } from '@opencook/ui';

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
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Cooks on other servers</h2>
      <form onSubmit={onSubmit} className="flex gap-2">
        <Input
          className="flex-1"
          aria-label="Their handle"
          placeholder="@name@their-server"
          value={ref}
          onChange={(e) => setRef(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
        <Button type="submit" variant="secondary" disabled={lookup.isPending}>
          {lookup.isPending ? 'Finding…' : 'Find'}
        </Button>
      </form>
      <FormError
        message={lookup.error instanceof Error ? lookup.error.message : null}
      />
      {lookup.data && <CookRow cook={lookup.data} />}
      {following.data && following.data.length > 0 && (
        <ul className="divide-y divide-border">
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
