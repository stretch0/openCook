import { useState } from 'react';
import type { Recipe } from '@opencook/schemas';
import { useSetVisibility } from '../lib/recipes';
import { FormError } from './auth-card';
import { Sheet } from './sheet';

/** The page anyone can open, signed in or not (served by the API at /r/:id). */
export function shareLink(recipeId: string) {
  return `${window.location.origin}/r/${recipeId}`;
}

/**
 * Sharing a recipe: a private one first needs its owner to say who may open
 * the link; then it's the link, to send or copy.
 */
export function ShareSheet({
  recipe,
  onClose,
}: {
  recipe: Recipe;
  onClose: () => void;
}) {
  const setVisibility = useSetVisibility(recipe.id);
  const [copied, setCopied] = useState(false);
  const link = shareLink(recipe.id);
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard refused (e.g. no permission): the link is selectable below.
    }
  };

  return (
    <Sheet label="Share recipe" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Share “{recipe.title}”</h2>
        <button
          type="button"
          className="text-sm text-stone-500"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      {recipe.visibility === 'private' ? (
        <>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Only you and your household can see this recipe. To share it, choose
            who can open the link:
          </p>
          <div className="space-y-2">
            <button
              type="button"
              className="btn-primary w-full"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('unlisted')}
            >
              Anyone with the link
            </button>
            <button
              type="button"
              className="btn-secondary w-full"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('public')}
            >
              Anyone, and list it in Discover
            </button>
          </div>
          <p className="text-xs text-stone-500">
            They don't need an account to read it, and can save it into their
            own recipe app by its link.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {recipe.visibility === 'public'
              ? 'Anyone can open this recipe, and it’s listed in Discover.'
              : 'Anyone with the link can open this recipe, no account needed.'}
          </p>
          <input
            className="input w-full text-sm"
            readOnly
            aria-label="Link"
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <div className="flex flex-wrap gap-2">
            {canShare && (
              <button
                type="button"
                className="btn-primary flex-1"
                onClick={() =>
                  void navigator
                    .share({ title: recipe.title, url: link })
                    .catch(() => undefined)
                }
              >
                Share…
              </button>
            )}
            <button
              type="button"
              className={`${canShare ? 'btn-secondary' : 'btn-primary'} flex-1`}
              onClick={copy}
            >
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <a
              className="btn-secondary flex-1 text-center"
              href={link}
              target="_blank"
              rel="noreferrer"
            >
              Preview
            </a>
          </div>
          {recipe.mine && (
            <button
              type="button"
              className="w-full text-center text-sm text-red-600"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('private')}
            >
              Stop sharing (the link stops working)
            </button>
          )}
        </>
      )}
      <FormError
        message={
          setVisibility.error instanceof Error
            ? setVisibility.error.message
            : null
        }
      />
    </Sheet>
  );
}
