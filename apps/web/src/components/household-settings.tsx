import { type FormEvent, useState } from 'react';
import type { HouseholdInvite } from '@opencook/schemas';
import { useMe, useOrigin } from '../lib/queries';
import {
  createHouseholdInvite,
  useHousehold,
  useHouseholdChange,
  useRenameHousehold,
} from '../lib/shopping';
import { FormError } from './auth-card';
import { inviteMessage } from './invite-sheet';
import { SignUpPrompt } from './sign-up-prompt';
import { Button, cardClass, cx, Input, useConfirm } from '@opencook/ui';

/** Who shares your shopping list, and inviting someone to. */
export function HouseholdSettings() {
  const [confirm, confirming] = useConfirm();
  const { data: me } = useMe();
  const household = useHousehold();
  const origin = useOrigin();
  const rename = useRenameHousehold();
  const leave = useHouseholdChange();
  const [invite, setInvite] = useState<HouseholdInvite | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!household.data) return null;
  const h = household.data;
  const link = invite ? `${origin}/join/${invite.code}` : null;

  const onRename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    rename.mutate(String(new FormData(e.currentTarget).get('household-name')));
  };

  const makeInvite = async () => {
    setError(null);
    try {
      setInvite(await createHouseholdInvite());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create an invite');
    }
  };

  const share = async () => {
    if (!link) return;
    try {
      if (navigator.share)
        await navigator.share({
          title: 'Shopping list invite',
          text: inviteMessage(me?.name),
          url: link,
        });
      else await navigator.clipboard.writeText(link);
    } catch {
      /* cancelled */
    }
  };

  return (
    <>
      <section className={cx(cardClass(), 'space-y-3')}>
        <h2 className="font-semibold">Household</h2>
        <p className="text-sm text-muted">
          Everyone in your household shares the shopping list, meal plan and
          pantry, and can see each other's recipes. Only you can change yours.
        </p>
        <form onSubmit={onRename} className="flex gap-2">
          <Input
            name="household-name"
            aria-label="Household name"
            defaultValue={h.name}
            key={h.name}
            required
            maxLength={100}
          />
          <Button
            type="submit"
            variant="secondary"
            className="shrink-0"
            disabled={rename.isPending}
          >
            Rename
          </Button>
        </form>
        <ul className="divide-y divide-border text-sm">
          {h.members.map((m) => (
            <li key={m.id} className="flex justify-between py-1.5">
              <span>
                {m.name}
                {m.id === me?.id ? ' (you)' : ''}
              </span>
              <span className="text-muted">
                {m.role === 'owner' ? 'Owner' : 'Member'}
              </span>
            </li>
          ))}
        </ul>
        {link ? (
          <div className="space-y-2 rounded-xl bg-accent-soft p-3 text-sm">
            <p>
              Send this link to whoever you shop with. It works once, for 7
              days. They'll need an account on this openCook.
            </p>
            <code className="block break-all rounded bg-surface p-2">
              {link}
            </code>
            <Button variant="secondary" onClick={share}>
              Share link
            </Button>
          </div>
        ) : me?.isAnonymous ? (
          <SignUpPrompt card={false} action="invite people to your household" />
        ) : (
          <Button variant="secondary" onClick={makeInvite}>
            Invite someone
          </Button>
        )}
        {h.members.length > 1 && (
          <button
            type="button"
            className="block text-sm text-danger"
            onClick={async () => {
              if (
                await confirm({
                  title: `Leave ${h.name}?`,
                  message: "You'll get a new, empty shopping list.",
                  confirmLabel: 'Leave',
                  danger: true,
                })
              ) {
                leave.mutate('leave');
              }
            }}
          >
            Leave household
          </button>
        )}
        <FormError
          message={
            error ?? rename.error?.message ?? leave.error?.message ?? null
          }
        />
      </section>
      {confirming}
    </>
  );
}
