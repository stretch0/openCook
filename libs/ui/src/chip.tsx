import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx.js';

/** A choice you can turn on and off (a filter). */
export function Chip({
  selected = false,
  count,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean;
  /** How many things it matches, shown after the label. */
  count?: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        'oc-chip',
        selected ? 'oc-chip-on' : 'oc-chip-off',
        className,
      )}
      {...rest}
    >
      {children}
      {count !== undefined && <span className="opacity-70">{count}</span>}
    </button>
  );
}

/** A small label that isn't interactive (a recipe's tags). */
export function Tag({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={cx('oc-tag', className)}>{children}</span>;
}
