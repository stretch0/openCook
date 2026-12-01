import type { HTMLAttributes } from 'react';
import { cx } from './cx.js';

export type CardProps = HTMLAttributes<HTMLElement> & {
  /** The element: a section for a titled block, else a div. */
  as?: 'div' | 'section' | 'article' | 'li';
  /** Inner spacing; none when the content brings its own (lists, images). */
  padding?: 'none' | 'sm' | 'md';
};

/** A raised surface for a group of content. */
export function Card({
  as: Tag = 'div',
  padding = 'md',
  className,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={cx(
        'oc-card',
        padding === 'md' && 'p-4',
        padding === 'sm' && 'p-2',
        className,
      )}
      {...rest}
    />
  );
}

/** The card look, for elements that aren't a Card (a link that is a card). */
export const cardClass = (padding: 'none' | 'sm' | 'md' = 'md') =>
  cx('oc-card', padding === 'md' && 'p-4', padding === 'sm' && 'p-2');
