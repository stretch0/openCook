import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { type TokenScope, apiTokenSchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { formatAgo } from '../lib/format';
import { useInstance, useOrigin } from '../lib/queries';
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

/**
 * ChatGPT has no link that fills in a custom connector, so its button copies
 * the address and opens Plugins, where "+ → Add custom MCP server" takes it.
 */
export const CHATGPT_PLUGINS_URL = 'https://chatgpt.com/plugins';

/**
 * Phones and tablets: Claude's and ChatGPT's apps open their links, and the
 * apps can't add a custom connector (only the web and desktop can). A link
 * pasted into the browser's address bar stays in the browser.
 */
export function isTouchDevice() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none) and (pointer: coarse)').matches
  );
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
  const [toChatGpt, setToChatGpt] = useState(false);
  const [claudeCopied, setClaudeCopied] = useState(false);
  const [onPhone] = useState(isTouchDevice);
  const endpoint = `${useOrigin()}/mcp`;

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
      return true;
    } catch {
      // The address is on screen to copy by hand.
      return false;
    }
  };
  const name = instance?.name ?? 'openCook';
  const claudeLink = claudeInstallLink(name, endpoint);
  const copyClaudeLink = async () => {
    try {
      await navigator.clipboard.writeText(claudeLink);
      setClaudeCopied(true);
    } catch {
      // Nothing to fall back to but a computer; the note says so.
    }
  };

  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">AI assistants</h2>
      <p className="text-sm text-muted">
        Let Claude or ChatGPT find and save recipes, plan meals and do the
        shopping list for you.
      </p>
      {onPhone ? (
        <div className="space-y-2 rounded-xl bg-surface-muted p-3 text-sm">
          <p>
            Claude and ChatGPT add connectors on the web or a computer, not in
            their phone apps. The easiest way is to open these settings on a
            computer. Once added, it works in their phone apps too.
          </p>
          <p>
            <b>Claude</b> from this phone: copy the link, paste it into your
            browser's address bar, and sign in to Claude there.
          </p>
          <Button
            variant="primary"
            className="w-full"
            onClick={() => void copyClaudeLink()}
          >
            {claudeCopied ? 'Link copied' : 'Copy link for Claude'}
          </Button>
          <p>
            <b>ChatGPT</b>: on chatgpt.com in a browser, choose <b>+</b>, then{' '}
            <b>Add custom MCP server</b>, and paste the address below.
          </p>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <a
            className={cx(buttonClass({ variant: 'primary' }), 'text-center')}
            href={claudeLink}
            target="_blank"
            rel="noreferrer noopener"
          >
            Add to Claude
          </a>
          <a
            className={cx(buttonClass({ variant: 'primary' }), 'text-center')}
            href={CHATGPT_PLUGINS_URL}
            target="_blank"
            rel="noreferrer noopener"
            onClick={() => {
              void copy();
              setToChatGpt(true);
            }}
          >
            Add to ChatGPT
          </a>
        </div>
      )}
      {toChatGpt && (
        <div role="status" className="rounded-xl bg-surface-muted p-3 text-sm">
          <p className="font-medium">
            {copied ? 'Address copied.' : 'Copy the address below.'} Then in
            ChatGPT:
          </p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            <li>
              Choose <b>+</b>, then <b>Add custom MCP server</b>.
            </li>
            <li>Name it {name} and paste the address.</li>
            <li>
              Create it, then sign in to openCook and choose what it may do.
            </li>
          </ol>
        </div>
      )}
      <div className="flex items-center gap-2 rounded-xl bg-accent-soft p-2 pl-3">
        <code className="min-w-0 flex-1 break-all text-sm font-medium text-accent-text">
          {endpoint}
        </code>
        <Button variant="secondary" className="shrink-0" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="text-sm text-muted">
        For other assistants, or if a button doesn't open: add a custom
        connector and paste this address. You'll sign in to openCook and choose
        what it may do. ChatGPT needs a plan that allows custom MCP servers.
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
