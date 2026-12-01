import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { type TokenScope, apiTokenSchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { formatAgo } from '../lib/format';
import { useInstance } from '../lib/queries';
import { Button, buttonClass, cardClass, cx } from '@opencook/ui';

export const SCOPE_LABELS: Record<TokenScope, string> = {
  'recipes:read': 'Read and search my recipes',
  'recipes:write': 'Save, change and delete my recipes',
  'lists:read': 'Read our shopping lists and purchase history',
  'lists:write': 'Add to, change and tick off our shopping lists',
  'plan:read': 'Read our meal plan and work out what it needs',
  'plan:write': 'Plan, move and remove meals',
  'pantry:read': 'Read our staples and what’s running low',
  'pantry:write': 'Change our staples and what’s running low',
};

/**
 * Claude's "install link": opens Add custom connector with the name and
 * address filled in; the person still confirms.
 * https://claude.com/docs/connectors/building/directory-vs-custom
 */
export function claudeInstallLink(name: string, url: string) {
  const params = new URLSearchParams({
    modal: 'add-custom-connector',
    connectorName: name,
    connectorUrl: url,
  });
  return `https://claude.ai/customize/connectors?${params}`;
}

const grantSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  scopes: z.array(z.string()),
  connectedAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

/** Connect Claude or ChatGPT: one address, and the apps you've connected. */
export function AiAssistants() {
  const queryClient = useQueryClient();
  const { data: instance } = useInstance();
  const [copied, setCopied] = useState(false);
  const endpoint = `${window.location.origin}/mcp`;

  const grants = useQuery({
    queryKey: ['grants'],
    queryFn: () => api('/oauth/grants', z.array(grantSchema)),
  });
  const disconnect = useMutation({
    mutationFn: (id: string) =>
      api(`/oauth/grants/${id}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['grants'] }),
  });
  // Tokens made before connectors could sign in: still listed so they can
  // be revoked, but no longer made here.
  const tokens = useQuery({
    queryKey: ['tokens'],
    queryFn: () => api('/tokens', z.array(apiTokenSchema)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      api(`/tokens/${id}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tokens'] }),
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(endpoint);
      setCopied(true);
    } catch {
      // The address is on screen to copy by hand.
    }
  };

  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">AI assistants</h2>
      <p className="text-sm text-muted">
        Let Claude or ChatGPT find and save recipes, plan meals and do the
        shopping list for you.
      </p>
      <a
        className={cx(
          buttonClass({ variant: 'primary' }),
          'block w-full text-center',
        )}
        href={claudeInstallLink(instance?.name ?? 'openCook', endpoint)}
        target="_blank"
        rel="noreferrer noopener"
      >
        Add to Claude
      </a>
      <div className="flex items-center gap-2 rounded-xl bg-accent-soft p-2 pl-3">
        <code className="min-w-0 flex-1 break-all text-sm font-medium text-accent-text">
          {endpoint}
        </code>
        <Button variant="secondary" className="shrink-0" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-sm text-muted">
        For ChatGPT, or if the button doesn't open: add a custom connector
        (ChatGPT: Settings → Apps & Connectors) and paste this address. You'll
        sign in to openCook and choose what it may do.
      </p>

      <div>
        <h3 className="oc-label">Connected</h3>
        {grants.data?.length || tokens.data?.length ? (
          <ul className="divide-y divide-border">
            {grants.data?.map((g) => (
              <li
                key={g.id}
                className="flex items-center justify-between gap-2 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">{g.clientName}</p>
                  <p className="text-muted">
                    {g.scopes.some((x) => x.endsWith(':write'))
                      ? 'read & write'
                      : 'read only'}{' '}
                    ·{' '}
                    {g.lastUsedAt
                      ? `used ${formatAgo(g.lastUsedAt)}`
                      : `connected ${formatAgo(g.connectedAt)}`}
                  </p>
                </div>
                <Button
                  variant="link"
                  danger

                  onClick={() => disconnect.mutate(g.id)}
                >
                  Disconnect
                </Button>
              </li>
            ))}
            {tokens.data?.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-2 py-2 text-sm"
              >
                <div>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-muted">
                    Token {t.prefix}… ·{' '}
                    {t.lastUsedAt
                      ? `used ${formatAgo(t.lastUsedAt)}`
                      : 'never used'}
                  </p>
                </div>
                <Button
                  variant="link"
                  danger

                  onClick={() => revoke.mutate(t.id)}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Nothing connected yet.</p>
        )}
      </div>
    </section>
  );
}
