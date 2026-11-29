import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { followersLabel } from '@opencook/domain';
import type { CookProfile } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { BackLink } from '../components/back-link';
import { RecipeCard } from '../components/recipe-card';
import { Sheet } from '../components/sheet';
import { useCook, useFollow, useMyCooks } from '../lib/social';

/** A cook's profile: their bio, follower counts and public recipes. */
export function CookProfilePage() {
  const { id } = useParams();
  const { data: cook, isPending, error } = useCook(id);

  if (isPending) return <p className="text-stone-500">Loading…</p>;
  if (error || !cook) {
    return (
      <>
        <BackLink to="/discover">Discover</BackLink>
        <p>We couldn't find this cook.</p>
      </>
    );
  }

  return (
    <>
      <BackLink to="/discover">Discover</BackLink>
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <Avatar name={cook.name} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold">{cook.name}</h1>
            {cook.followsMe && (
              <p className="text-sm text-stone-500">Follows you</p>
            )}
          </div>
        </div>
        {cook.bio && (
          <p className="whitespace-pre-line text-stone-700 dark:text-stone-300">
            {cook.bio}
          </p>
        )}
        <Counts cook={cook} />
      </header>

      {cook.isMe ? (
        <Link to="/settings" className="btn-secondary w-full">
          Edit your profile
        </Link>
      ) : (
        <FollowButton cook={cook} />
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Public recipes</h2>
        {cook.recipes.length ? (
          cook.recipes.map((r) => <RecipeCard key={r.id} recipe={r} />)
        ) : (
          <p className="text-stone-500">
            {cook.isMe
              ? 'Recipes you make public show here.'
              : 'No public recipes yet.'}
          </p>
        )}
      </section>
    </>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-brand-100 text-xl font-semibold text-brand-700 dark:bg-stone-800 dark:text-brand-500"
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

function FollowButton({ cook }: { cook: CookProfile }) {
  const follow = useFollow(cook.id);
  return (
    <>
      <button
        type="button"
        className={`${cook.followedByMe ? 'btn-secondary' : 'btn-primary'} w-full`}
        aria-pressed={cook.followedByMe}
        disabled={follow.isPending}
        onClick={() => follow.mutate(!cook.followedByMe)}
      >
        {cook.followedByMe ? 'Unfollow' : 'Follow'}
      </button>
      <FormError
        message={follow.error ? "Couldn't change that. Try again." : null}
      />
    </>
  );
}

/**
 * Anyone can see how many followers a cook has. Only you can see who
 * follows you, so the counts open lists on your own profile only.
 */
function Counts({ cook }: { cook: CookProfile }) {
  const [open, setOpen] = useState<'followers' | 'following' | null>(null);
  const followers = followersLabel(cook.followers);
  const following = `${cook.following} following`;
  if (!cook.isMe) {
    return (
      <p className="text-sm text-stone-500">
        {followers} · {following}
      </p>
    );
  }
  return (
    <>
      <p className="flex gap-4 text-sm">
        <button
          type="button"
          className="text-brand-600"
          onClick={() => setOpen('followers')}
        >
          {followers}
        </button>
        <button
          type="button"
          className="text-brand-600"
          onClick={() => setOpen('following')}
        >
          {following}
        </button>
      </p>
      {open && <CooksSheet which={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CooksSheet({
  which,
  onClose,
}: {
  which: 'followers' | 'following';
  onClose: () => void;
}) {
  const { data: cooks, isPending } = useMyCooks(which);
  const title = which === 'followers' ? 'Your followers' : 'You follow';
  return (
    <Sheet label={title} onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <button
          type="button"
          className="text-sm text-brand-600"
          onClick={onClose}
        >
          Done
        </button>
      </div>
      {which === 'followers' && (
        <p className="text-sm text-stone-500">Only you can see this list.</p>
      )}
      {isPending ? (
        <p className="text-stone-500">Loading…</p>
      ) : cooks?.length ? (
        <ul className="divide-y divide-stone-200 dark:divide-stone-800">
          {cooks.map((c) => (
            <li key={c.id}>
              {c.remote ? (
                <a
                  href={c.remote.url ?? c.id}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="block py-2"
                >
                  <span className="font-medium">{c.name}</span>
                  <span className="block truncate text-sm text-stone-500">
                    {c.remote.handle ?? new URL(c.id).host} · on another server
                  </span>
                </a>
              ) : (
                <Link
                  to={`/cooks/${c.id}`}
                  onClick={onClose}
                  className="block py-2"
                >
                  <span className="font-medium">{c.name}</span>
                  {c.bio && (
                    <span className="block truncate text-sm text-stone-500">
                      {c.bio}
                    </span>
                  )}
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-stone-500">
          {which === 'followers'
            ? 'Nobody follows you yet.'
            : "You don't follow anyone yet."}
        </p>
      )}
    </Sheet>
  );
}
