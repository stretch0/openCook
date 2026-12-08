import { useEffect, useState } from 'react';
import type { HouseholdInvite } from '@opencook/schemas';
import { useMe, useOrigin } from '../lib/queries';
import { createHouseholdInvite, useHousehold } from '../lib/shopping';
import { FormError } from './auth-card';
import { SignUpPrompt } from './sign-up-prompt';
import { Button, Sheet } from '@opencook/ui';

const HINT_KEY = 'opencook:share-hint-dismissed';

function hintDismissed() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

/** "Alex", "Alex and Sam", "Alex, Sam and Jo", "4 others". */
export function othersText(names: string[]) {
  if (names.length > 3) return `${names.length} others`;
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Who shares this with you: "You and Alex · Invite", or "Just you · Share
 * this list" (which can be put away; the page's menu still has it).
 */
export function SharedWith({ what }: { what: 'list' | 'plan' }) {
  const { data: me } = useMe();
  const household = useHousehold();
  const [inviting, setInviting] = useState(false);
  const [dismissed, setDismissed] = useState(hintDismissed);
  if (!household.data || !me) return null;
  const others = household.data.members
    .filter((m) => m.id !== me.id)
    .map((m) => m.name);
  if (!others.length && dismissed) return null;

  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <span className="min-w-0 truncate">
        {others.length ? `You and ${othersText(others)}` : 'Just you'}
      </span>
      <span aria-hidden>·</span>
      <Button
        variant="link"
        size="sm"
        className="shrink-0"
        onClick={() => setInviting(true)}
      >
        {others.length ? 'Invite' : `Share this ${what}`}
      </Button>
      {!others.length && (
        <button
          type="button"
          className="ml-auto shrink-0 px-1 text-muted"
          aria-label="Hide this"
          onClick={() => {
            try {
              localStorage.setItem(HINT_KEY, '1');
            } catch {
              /* private mode: hidden until reload */
            }
            setDismissed(true);
          }}
        >
          ✕
        </button>
      )}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </div>
  );
}

/** What goes with an invite link when it's sent, so it reads as an invite. */
export function inviteMessage(name?: string) {
  return `${name ? `${name} invited you` : "You're invited"} to share our shopping list and meal plan on openCook. Tap the link to join:`;
}

/** A household invite link to copy or send, saying what it shares. */
export function InviteSheet({ onClose }: { onClose: () => void }) {
  const { data: me } = useMe();
  const origin = useOrigin();
  const [invite, setInvite] = useState<HouseholdInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Inviting needs an account: guests are asked to sign up instead.
  const account = !!me && !me.isAnonymous;

  useEffect(() => {
    if (!account) return;
    let live = true;
    createHouseholdInvite().then(
      (i) => live && setInvite(i),
      (e: unknown) =>
        live &&
        setError(e instanceof Error ? e.message : 'Could not make a link'),
    );
    return () => {
      live = false;
    };
  }, [account]);

  const link = invite ? `${origin}/join/${invite.code}` : null;
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError('Copying isn’t allowed here. Select the link and copy it.');
    }
  };
  const share = async () => {
    if (!link) return;
    try {
      await navigator.share({
        title: 'Shopping list invite',
        text: inviteMessage(me?.name),
        url: link,
      });
    } catch {
      /* cancelled */
    }
  };

  if (me && !account) {
    return (
      <Sheet label="Invite someone" onClose={onClose}>
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Invite someone</h2>
          <SignUpPrompt
            card={false}
            action="invite people to share your list and plan"
          />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet label="Invite someone" onClose={onClose}>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Invite someone</h2>
        <p className="text-sm">
          They'll share your shopping list, meal plan and pantry, seeing changes
          as you make them, and can tick things off in the shop. They can see
          your recipes too, but only you can change them.
        </p>
        <p className="text-sm text-muted">
          The link works once, for 7 days. They'll need an account on this
          openCook.
        </p>
        {link ? (
          <code className="block break-all rounded-lg bg-surface-muted p-2 text-sm">
            {link}
          </code>
        ) : (
          !error && <p className="text-sm text-muted">Making a link…</p>
        )}
        <div className="flex gap-2">
          <Button
            variant="primary"
            className="flex-1"
            disabled={!link}
            onClick={copy}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <Button variant="secondary" disabled={!link} onClick={share}>
              Send…
            </Button>
          )}
        </div>
        <FormError message={error} />
        <p className="text-xs text-muted">
          See who's in your household, or leave it, in Settings.
        </p>
      </div>
    </Sheet>
  );
}
