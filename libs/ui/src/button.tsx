import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx.js';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonStyle = {
  /** primary: the one main action; secondary: others; tertiary: quiet; link: inline. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Destructive (Delete, Remove). */
  danger?: boolean;
};

/**
 * The classes for a button. Use it to make a link (a router Link or <a>)
 * look like a button; otherwise use <Button>.
 */
export function buttonClass({
  variant = 'secondary',
  size = 'md',
  danger = false,
}: ButtonStyle = {}): string {
  if (variant === 'link') {
    return cx(
      'oc-btn-link',
      size === 'sm' && 'text-sm',
      danger && 'oc-btn-danger',
    );
  }
  return cx(
    'oc-btn',
    `oc-btn-${variant}`,
    size !== 'md' && `oc-btn-${size}`,
    danger && 'oc-btn-danger',
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyle;

export function Button({
  variant,
  size,
  danger,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(buttonClass({ variant, size, danger }), className)}
      {...rest}
    />
  );
}
