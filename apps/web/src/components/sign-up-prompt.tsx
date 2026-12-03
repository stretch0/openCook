import { Link, useLocation } from 'react-router-dom';
import { buttonClass, cardClass, cx } from '@opencook/ui';

/**
 * In place of something only accounts can do (connecting AI assistants,
 * the fediverse, sharing, invites), for guests and people not signed in.
 */
export function SignUpPrompt({
  title,
  action,
  card = true,
}: {
  /** The section's heading, e.g. "AI assistants". */
  title?: string;
  /** What signing up lets them do: "Sign up to {action}." */
  action: string;
  card?: boolean;
}) {
  const { pathname, search } = useLocation();
  const next = `?next=${encodeURIComponent(pathname + search)}`;
  return (
    <section className={cx(card && cardClass(), 'space-y-3')}>
      {title && <h2 className="font-semibold">{title}</h2>}
      <p className="text-sm text-muted">
        Sign up to {action}. Everything you've saved as a guest comes with you.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to={`/register${next}`}
          className={buttonClass({ variant: 'primary', size: 'sm' })}
        >
          Sign up
        </Link>
        <Link
          to={`/login${next}`}
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          Sign in
        </Link>
      </div>
    </section>
  );
}
