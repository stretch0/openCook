import { type ReactNode, useCallback, useRef, useState } from 'react';
import { Button } from './button.js';
import { Sheet } from './sheet.js';

export type ConfirmOptions = {
  /** The question, e.g. "Delete “Pancakes”?" Also the sheet's name. */
  title: string;
  /** What happens, if it needs saying. */
  message?: string;
  /** The button that does it, e.g. "Delete". */
  confirmLabel: string;
  /** Red, for things that can't be undone. */
  danger?: boolean;
};

/**
 * Asks before doing something, in a sheet like the rest of the app rather
 * than the browser's own dialog. Render the element it returns, then
 * `if (await confirm({...}))`.
 */
export function useConfirm(): [
  (options: ConfirmOptions) => Promise<boolean>,
  ReactNode,
] {
  const [asking, setAsking] = useState<ConfirmOptions | null>(null);
  const answer = useRef<(yes: boolean) => void>(() => undefined);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        answer.current(false);
        answer.current = resolve;
        setAsking(options);
      }),
    [],
  );
  const done = (yes: boolean) => {
    answer.current(yes);
    answer.current = () => undefined;
    setAsking(null);
  };

  const element = asking ? (
    <Sheet label={asking.title} onClose={() => done(false)}>
      <h2 className="text-lg font-semibold">{asking.title}</h2>
      {asking.message && <p className="text-sm text-muted">{asking.message}</p>}
      <div className="flex gap-2">
        <Button
          variant="primary"
          danger={asking.danger}
          className="flex-1"
          onClick={() => done(true)}
        >
          {asking.confirmLabel}
        </Button>
        <Button variant="secondary" onClick={() => done(false)}>
          Cancel
        </Button>
      </div>
    </Sheet>
  ) : null;

  return [confirm, element];
}
