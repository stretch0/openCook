import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { fediverseSettingsSchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { FormError } from './auth-card';

/**
 * Let people on Mastodon and other fediverse servers follow you: your public
 * recipes then appear in their timelines.
 */
export function FediverseSettings() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['fediverse'],
    queryFn: () => api('/fediverse', fediverseSettingsSchema),
  });
  // What's typed, once something is; until then, their name or a suggestion.
  const [typed, setUsername] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const save = useMutation({
    mutationFn: (body: { enabled: boolean; username?: string }) =>
      api('/fediverse', fediverseSettingsSchema, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: (result) => queryClient.setQueryData(['fediverse'], result),
  });

  if (!data) return null;
  const username = typed ?? data.username ?? data.suggestedUsername;
  const host = window.location.host;
  // Once people elsewhere follow the name, it stays.
  const locked = data.enabled && data.followers > 0;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ enabled: true, username: username.trim().toLowerCase() });
  };

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Fediverse</h2>
      <p className="text-sm text-stone-600 dark:text-stone-400">
        Let people on Mastodon and other fediverse apps follow you. Your{' '}
        <b>public</b> recipes appear in their timelines; nothing else leaves
        this server.
      </p>
      {data.enabled && data.handle ? (
        <>
          <div className="rounded-xl bg-brand-50 p-3 dark:bg-brand-500/10">
            <p className="text-sm text-stone-600 dark:text-stone-400">
              People can follow you at
            </p>
            <p className="break-all font-semibold text-brand-700">
              {data.handle}
            </p>
            <p className="mt-1 text-sm text-stone-500">
              {data.followers === 0
                ? 'No followers elsewhere yet.'
                : data.followers === 1
                  ? '1 follower elsewhere.'
                  : `${data.followers} followers elsewhere.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(data.handle as string);
                  setCopied(true);
                } catch {
                  // The handle is on screen to copy by hand.
                }
              }}
            >
              {copied ? 'Copied' : 'Copy handle'}
            </button>
            <a
              className="btn-secondary flex-1 text-center"
              href={`/@${data.username}`}
              target="_blank"
              rel="noreferrer"
            >
              Public profile
            </a>
          </div>
          {!locked && (
            <form onSubmit={onSubmit} className="flex gap-2">
              <UsernameInput
                value={username}
                onChange={setUsername}
                host={host}
              />
              <button
                className="btn-secondary"
                disabled={save.isPending || username === data.username}
              >
                Rename
              </button>
            </form>
          )}
          <button
            type="button"
            className="btn-link btn-sm btn-danger"
            disabled={save.isPending}
            onClick={() => {
              if (
                window.confirm(
                  'Stop sharing with the fediverse? Your followers there will be removed.',
                )
              ) {
                save.mutate({ enabled: false });
              }
            }}
          >
            Turn off
          </button>
        </>
      ) : (
        <form onSubmit={onSubmit} className="space-y-2">
          <UsernameInput value={username} onChange={setUsername} host={host} />
          <button className="btn-primary w-full" disabled={save.isPending}>
            Turn on
          </button>
        </form>
      )}
      <FormError
        message={save.error instanceof Error ? save.error.message : null}
      />
    </section>
  );
}

function UsernameInput({
  value,
  onChange,
  host,
}: {
  value: string;
  onChange: (v: string) => void;
  host: string;
}) {
  return (
    <label className="flex flex-1 items-center gap-1 rounded-xl border border-stone-300 bg-white px-3 focus-within:border-brand-500 dark:border-stone-700 dark:bg-stone-900">
      <span className="text-stone-500">@</span>
      <input
        aria-label="Fediverse username"
        className="min-w-0 flex-1 bg-transparent py-2 outline-none"
        value={value}
        onChange={(e) =>
          onChange(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
        }
        maxLength={30}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <span className="truncate text-sm text-stone-500">@{host}</span>
    </label>
  );
}
