import type { ReactNode } from 'react';
import { cardClass, cx, Notice } from '@opencook/ui';

export function AuthCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-svh place-items-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/favicon.svg" alt="" className="h-14 w-14" />
          <h1 className="text-2xl font-semibold">{title}</h1>
        </div>
        <div className={cx(cardClass(), 'space-y-4')}>{children}</div>
      </div>
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <Notice tone="error">{message}</Notice>;
}
