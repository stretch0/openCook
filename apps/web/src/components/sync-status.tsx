import { useSyncState } from '../lib/list-sync';

/** "2 changes waiting to sync", "Offline", or nothing when all is sent. */
export function syncMessage(waiting: number, online: boolean) {
  const changes =
    waiting === 1
      ? '1 change waiting to sync'
      : `${waiting} changes waiting to sync`;
  if (!online) return waiting ? `Offline · ${changes}` : 'Offline';
  return waiting ? changes : null;
}

export function SyncStatus({ className = '' }: { className?: string }) {
  const { waiting, online } = useSyncState();
  const message = syncMessage(waiting, online);
  return (
    <p
      role="status"
      className={`flex items-center gap-1.5 text-sm text-muted ${
        message ? '' : 'sr-only'
      } ${className}`}
    >
      {message && (
        <span
          aria-hidden
          className={`h-2 w-2 rounded-full ${
            online ? 'bg-accent' : 'bg-faint'
          }`}
        />
      )}
      {message}
    </p>
  );
}
