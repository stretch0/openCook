import { type ReactNode, type RefObject, useEffect, useRef } from 'react';

/**
 * A panel that slides up from the bottom on phones, centred on wider screens.
 *
 * It's a native modal <dialog>, so it sits in the browser's top layer, above
 * everything (the tab bar included), keeps focus inside, closes on Escape,
 * and the page behind can't be reached by keyboard or screen reader. On
 * phones it rises above the on-screen keyboard, so what's being typed in
 * stays in view.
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

  useAboveKeyboard(ref);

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

/**
 * Phones draw the keyboard over the page rather than resizing it, which
 * would cover a sheet pinned to the bottom. The visual viewport says how
 * much is covered: lift the sheet by that much, fit it in what's left, and
 * keep the field being typed in on screen.
 */
function useAboveKeyboard(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!dialog || !vv) return;
    const update = () => {
      const covered = Math.max(
        0,
        Math.round(window.innerHeight - vv.height - vv.offsetTop),
      );
      // Small differences are browser chrome, not a keyboard.
      const keyboard = covered > 80 ? covered : 0;
      dialog.style.marginBottom = keyboard ? `${keyboard}px` : '';
      dialog.style.maxHeight = keyboard
        ? `${Math.floor(vv.height - 16)}px`
        : '';
      const focused = document.activeElement;
      if (
        keyboard &&
        focused instanceof HTMLElement &&
        dialog.contains(focused)
      ) {
        focused.scrollIntoView({ block: 'nearest' });
      }
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    dialog.addEventListener('focusin', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      dialog.removeEventListener('focusin', update);
    };
  }, [ref]);
}
