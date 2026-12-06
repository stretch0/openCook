import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { fediverseSettingsSchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { useOrigin } from '../lib/queries';
import { FormError } from './auth-card';
import { Button, buttonClass, cardClass, cx, useConfirm } from '@opencook/ui';

/**
 * Let people on Mastodon and other fediverse servers follow you: your public
 * recipes then appear in their timelines.
 */
export function FediverseSettings() {
  const [confirm, confirming] = useConfirm();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['fediverse'],
    queryFn: () => api('/fediverse', fediverseSettingsSchema),
  });
  // What's typed, once something is; until then, their name or a suggestion.
  const [typed, setUsername] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const host = new URL(useOrigin()).host;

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
  // Once people elsewhere follow the name, it stays.
  const locked = data.enabled && data.followers > 0;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ enabled: true, username: username.trim().toLowerCase() });
  };

  return (
    <>
      <section className={cx(cardClass(), 'space-y-3')}>
        <h2 className="font-semibold">Fediverse</h2>
        <p className="text-sm text-muted">
          Let people on Mastodon and other fediverse apps follow you. Your{' '}
          <b>public</b> recipes appear in their timelines; nothing else leaves
          this server.
        </p>
        {data.enabled && data.handle ? (
          <>
            <div className="rounded-xl bg-accent-soft p-3">
              <p className="text-sm text-muted">People can follow you at</p>
              <p className="break-all font-semibold text-accent-text">
                {data.handle}
              </p>
              <p className="mt-1 text-sm text-muted">
                {data.followers === 0
                  ? 'No followers elsewhere yet.'
                  : data.followers === 1
                    ? '1 follower elsewhere.'
                    : `${data.followers} followers elsewhere.`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                className="flex-1"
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
              </Button>
              <a
                className={cx(
                  buttonClass({ variant: 'secondary' }),
                  'flex-1 text-center',
                )}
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
                <Button
                  type="submit"
                  variant="secondary"

                  disabled={save.isPending || username === data.username}
                >
                  Rename
                </Button>
              </form>
            )}
            <Button
              variant="link"
              size="sm"
              danger

              disabled={save.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: 'Stop sharing with the fediverse?',
                    message: 'Your followers there will be removed.',
                    confirmLabel: 'Turn off',
                    danger: true,
                  })
                ) {
                  save.mutate({ enabled: false });
                }
              }}
            >
              Turn off
            </Button>
          </>
        ) : (
          <form onSubmit={onSubmit} className="space-y-2">
            <UsernameInput
              value={username}
              onChange={setUsername}
              host={host}
            />
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={save.isPending}
            >
              Turn on
            </Button>
          </form>
        )}
        <FormError
          message={save.error instanceof Error ? save.error.message : null}
        />
      </section>
      {confirming}
    </>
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
    <label className="flex min-w-0 flex-1 items-center gap-1 rounded-xl border border-border-strong bg-surface px-3 focus-within:border-focus">
      <span className="text-muted">@</span>
      <input
        aria-label="Fediverse username"
        className="w-0 min-w-16 flex-1 bg-transparent py-2 outline-none"
        value={value}
        onChange={(e) =>
          onChange(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
        }
        maxLength={30}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <span className="min-w-0 shrink truncate text-sm text-muted">
        @{host}
      </span>
    </label>
  );
}
