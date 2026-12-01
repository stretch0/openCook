import type { InputHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx.js';

type BoxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  children?: ReactNode;
  /** A second, quieter line under the label. */
  description?: ReactNode;
};

/** A tick box with its label; the whole row is tappable. */
export function Checkbox({
  children,
  description,
  className,
  ...rest
}: BoxProps) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-3', className)}>
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
        {...rest}
      />
      {(children || description) && (
        <span>
          {children}
          {description && (
            <span className="block text-sm text-muted">{description}</span>
          )}
        </span>
      )}
    </label>
  );
}

/** An on/off switch with its label, for settings that apply straight away. */
export function Switch({
  children,
  description,
  className,
  ...rest
}: BoxProps) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-center justify-between gap-3',
        className,
      )}
    >
      <span>
        <span className="font-medium">{children}</span>
        {description && (
          <span className="block text-sm text-muted">{description}</span>
        )}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" {...rest} />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-border-strong transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-focus after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5"
      />
    </label>
  );
}
