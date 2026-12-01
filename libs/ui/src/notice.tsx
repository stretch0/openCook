import type { ReactNode } from 'react';
import { cx } from './cx.js';

/** A short message in the flow of the page: information or an error. */
export function Notice({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'error';
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'rounded-xl px-3 py-2 text-sm',
        tone === 'error'
          ? 'bg-danger-soft text-danger'
          : 'bg-accent-soft text-accent-text',
        className,
      )}
    >
      {children}
    </p>
  );
}
