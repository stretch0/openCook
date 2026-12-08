import { useState } from 'react';
import type { Recipe } from '@opencook/schemas';
import { useOrigin } from '../lib/queries';
import { useSetVisibility } from '../lib/recipes';
import { useMe } from '../lib/queries';
import { FormError } from './auth-card';
import { SignUpPrompt } from './sign-up-prompt';
import { Button, buttonClass, cx, Input, Sheet } from '@opencook/ui';

/** The recipe's address: the app signed in, a page anyone can read signed out. */
export function shareLink(origin: string, recipeId: string) {
  return `${origin}/recipes/${recipeId}`;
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
  const { data: me } = useMe();
  const [copied, setCopied] = useState(false);
  const link = shareLink(useOrigin(), recipe.id);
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
        <Button variant="tertiary" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
      {recipe.visibility === 'private' && me?.isAnonymous ? (
        // Sharing by link or in Discover needs an account.
        <SignUpPrompt
          card={false}
          action="share recipes by link or in Discover"
        />
      ) : recipe.visibility === 'private' ? (
        <>
          <p className="text-sm text-muted">
            Only you and your household can see this recipe. To share it, choose
            who can open the link:
          </p>
          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('unlisted')}
            >
              Anyone with the link
            </Button>
            <Button
              variant="secondary"
              className="w-full"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('public')}
            >
              Anyone, and list it in Discover
            </Button>
          </div>
          <p className="text-xs text-muted">
            They don't need an account to read it, and can save it into their
            own recipe app by its link.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">
            {recipe.visibility === 'public'
              ? 'Anyone can open this recipe, and it’s listed in Discover.'
              : 'Anyone with the link can open this recipe, no account needed.'}
          </p>
          <Input
            className="w-full text-sm"
            readOnly
            aria-label="Link"
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <div className="flex flex-wrap gap-2">
            {canShare && (
              <Button
                variant="primary"
                className="flex-1"
                onClick={() =>
                  void navigator
                    .share({ title: recipe.title, url: link })
                    .catch(() => undefined)
                }
              >
                Share…
              </Button>
            )}
            <Button
              variant={canShare ? 'secondary' : 'primary'}
              className="flex-1"
              onClick={copy}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <a
              className={cx(
                buttonClass({ variant: 'secondary' }),
                'flex-1 text-center',
              )}
              href={link}
              target="_blank"
              rel="noreferrer"
            >
              Preview
            </a>
          </div>
          {recipe.mine && (
            <Button
              variant="link"
              size="sm"
              danger
              className="w-full justify-center"
              disabled={setVisibility.isPending}
              onClick={() => setVisibility.mutate('private')}
            >
              Stop sharing (the link stops working)
            </Button>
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
