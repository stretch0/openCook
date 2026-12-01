import { type ReactNode, useEffect, useRef } from 'react';

/**
 * A panel that slides up from the bottom on phones, centred on wider screens.
 *
 * It's a native modal <dialog>, so it sits in the browser's top layer, above
 * everything (the tab bar included), keeps focus inside, closes on Escape,
 * and the page behind can't be reached by keyboard or screen reader.
 */
export function Sheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal?.();
    // The page behind stays put while the sheet is open.
    const { overflow } = document.documentElement.style;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = overflow;
      if (dialog.open) dialog.close?.();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="m-0 mx-auto mt-auto max-h-[85svh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-0 text-text shadow-md backdrop:bg-scrim sm:my-auto sm:rounded-2xl"
      onCancel={(e) => {
        // Escape: let the owner decide, so React state stays the source of truth.
        e.preventDefault();
        close.current();
      }}
      onClick={(e) => {
        // A click on the dialog itself (not its content) is the backdrop.
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </dialog>
  );
}
