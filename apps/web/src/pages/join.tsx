import { useNavigate, useParams } from 'react-router-dom';
import { FormError } from '../components/auth-card';
import {
  useHousehold,
  useHouseholdChange,
  useInvitePreview,
} from '../lib/shopping';
import { Button, cardClass, cx } from '@opencook/ui';

/** Where a household invite link lands: shows whose kitchen it is, then joins. */
export function JoinPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const preview = useInvitePreview(code);
  const current = useHousehold();
  const join = useHouseholdChange();

  if (preview.isPending) return <p className="text-muted">Loading…</p>;
  if (preview.error || !preview.data) {
    return (
      <div className={cx(cardClass(), 'space-y-2')}>
        <h1 className="text-xl font-semibold">This invite doesn't work</h1>
        <p className="text-muted">{preview.error?.message}</p>
      </div>
    );
  }
  const p = preview.data;
  if (p.alreadyMember) {
    return (
      <div className={cx(cardClass(), 'space-y-3')}>
        <h1 className="text-xl font-semibold">
          You're already in {p.householdName}
        </h1>
        <Button
          variant="primary"

          onClick={() => navigate('/list')}
        >
          Open the shopping list
        </Button>
      </div>
    );
  }
  const others = (current.data?.members.length ?? 1) > 1;
  return (
    <div className={cx(cardClass(), 'space-y-3')}>
      <h1 className="text-xl font-semibold">Join {p.householdName}?</h1>
      <p className="text-muted">
        {p.invitedBy ? `${p.invitedBy} invited you` : "You've been invited"} to
        share a shopping list and, soon, a meal plan and pantry.
      </p>
      <p className="text-sm text-muted">
        Anything still on your own shopping list comes with you.
        {others ? ` You'll leave ${current.data?.name}.` : ''} Your recipes stay
        yours.
      </p>
      <FormError message={join.error?.message ?? null} />
      <div className="flex gap-2">
        <Button
          variant="primary"

          disabled={join.isPending}
          onClick={() =>
            join.mutate(
              { code },
              { onSuccess: () => navigate('/list', { replace: true }) },
            )
          }
        >
          Join {p.householdName}
        </Button>
        <Button
          variant="secondary"

          onClick={() => navigate('/')}
        >
          Not now
        </Button>
      </div>
    </div>
  );
}
