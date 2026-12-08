import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BIO_MAX, meSchema, type UpdateMe } from '@opencook/schemas';
import { FormError } from '../components/auth-card';
import { InstallButton } from '../components/install-button';
import { AiAssistants } from '../components/ai-assistants';
import { HouseholdSettings } from '../components/household-settings';
import { RecipeTransfer } from '../components/recipe-transfer';
import { SignUpPrompt } from '../components/sign-up-prompt';
import { FediverseSettings } from '../components/fediverse-settings';
import { api } from '../lib/api';
import { authClient } from '../lib/auth-client';
import { forgetCache } from '../lib/cache';
import { authErrorMessage } from '../lib/auth-errors';
import { useMe } from '../lib/queries';
import { type ThemeChoice, useTheme } from '../lib/theme';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Input,
  Label,
  Select,
  Switch,
  Textarea,
} from '@opencook/ui';

export function SettingsPage() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const guest = !!me?.isAnonymous;

  const updateMe = useMutation({
    mutationFn: (body: UpdateMe) =>
      api('/me', meSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: (data) => queryClient.setQueryData(['me'], data),
  });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    updateMe.mutate({
      name: String(form.get('name')),
      // Guests have no public profile, so no bio.
      ...(guest ? {} : { bio: String(form.get('bio') ?? '') }),
      units: form.get('units') as UpdateMe['units'],
      timezone: String(form.get('timezone')),
      findable: form.get('findable') === 'on',
      newRecipeVisibility: form.get(
        'newRecipeVisibility',
      ) as UpdateMe['newRecipeVisibility'],
    });
  };

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const signOut = async () => {
    if (
      guest &&
      !window.confirm(
        "You're a guest: once you sign out, what you've saved is gone. Sign out anyway?",
      )
    ) {
      return;
    }
    setSigningOut(true);
    setSignOutError(null);
    const fallback = "Couldn't sign out. Check your connection and try again.";
    try {
      // Better Auth reports failures in the result rather than throwing.
      const { error } = await authClient.signOut();
      if (error) {
        setSignOutError(authErrorMessage(error, fallback));
        setSigningOut(false);
        return;
      }
    } catch {
      setSignOutError(fallback);
      setSigningOut(false);
      return;
    }
    await forgetCache(queryClient);
    navigate('/login', { replace: true, state: { signedOut: true } });
  };

  if (!me) {
    return (
      <>
        <h1 className="sr-only">Settings</h1>
        <SignedOut />
        <SignUpPrompt
          title="AI assistants"
          action="connect AI assistants like Claude or ChatGPT"
        />
        <section className={cx(cardClass(), 'space-y-3')}>
          <h2 className="font-semibold">This device</h2>
          <Appearance />
          <InstallButton />
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className="sr-only">Settings</h1>

      {guest && <GuestAccount />}

      <form onSubmit={onSubmit} className={cx(cardClass(), 'space-y-3')}>
        <h2 className="font-semibold">Profile</h2>
        <div>
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" defaultValue={me.name} required />
        </div>
        {!guest && (
          <>
            <div>
              <Label htmlFor="bio">About you</Label>
              <Textarea
                id="bio"
                name="bio"
                rows={2}
                maxLength={BIO_MAX}
                placeholder="What do you like to cook?"
                defaultValue={me.bio ?? ''}
              />
              <p className="mt-1 text-sm text-muted">
                Shown on{' '}
                <Link
                  className={buttonClass({ variant: 'link' })}
                  to={`/cooks/${me.id}`}
                >
                  your profile
                </Link>
                , with your public recipes.
              </p>
            </div>
            <Switch
              name="findable"
              defaultChecked={me.findable}
              description="People on this openCook can find you by name in Discover to follow you. They only ever see your public recipes."
            >
              Let people here find me
            </Switch>
            <div>
              <Label htmlFor="newRecipeVisibility">
                Who can see new recipes
              </Label>
              <Select
                id="newRecipeVisibility"
                name="newRecipeVisibility"
                defaultValue={me.newRecipeVisibility}
              >
                <option value="public">Anyone, and listed in Discover</option>
                <option value="unlisted">Anyone with the link</option>
                <option value="private">Only me</option>
              </Select>
              <p className="mt-1 text-sm text-muted">
                For recipes you write, import or add from an AI assistant. You
                can change each one. Recipes you save from other cooks stay
                private.
              </p>
            </div>
          </>
        )}
        <div>
          <Label htmlFor="units">Show amounts in</Label>
          <Select id="units" name="units" defaultValue={me.units}>
            <option value="metric">Metric (g, ml)</option>
            <option value="imperial">US (oz, cups)</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="timezone">Time zone</Label>
          <Select id="timezone" name="timezone" defaultValue={me.timezone}>
            {timeZones(me.timezone).map((tz: string) => (
              <option key={tz}>{tz}</option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="primary" disabled={updateMe.isPending}>
          {updateMe.isSuccess ? 'Saved' : 'Save'}
        </Button>
      </form>

      {me.role === 'admin' && (
        <Link
          to="/admin"
          className={cx(cardClass(), 'block font-medium text-accent-text')}
        >
          Admin: invites to this openCook →
        </Link>
      )}

      <HouseholdSettings />

      <RecipeTransfer />

      {guest ? (
        <>
          <SignUpPrompt
            title="Fediverse"
            action="share your public recipes on Mastodon and the fediverse"
          />
          <SignUpPrompt
            title="AI assistants"
            action="connect AI assistants like Claude or ChatGPT"
          />
        </>
      ) : (
        <>
          <FediverseSettings />

          <AiAssistants />

          <Passkeys />

          <ChangePassword />
        </>
      )}

      <section className={cx(cardClass(), 'space-y-3')}>
        <h2 className="font-semibold">This device</h2>
        <Appearance />
        <InstallButton />
        <Button
          variant="secondary"
          className="w-full"
          onClick={signOut}
          disabled={signingOut}
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
        <FormError message={signOutError} />
      </section>
    </>
  );
}

/** Not signed in: what saving does, and the ways in. */
function SignedOut() {
  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Your account</h2>
      <p className="text-sm text-muted">
        You're not signed in. You can still save recipes and use the list: the
        first thing you save makes you a guest on this device, and you can sign
        up later to keep it all.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to="/login?next=%2Fsettings"
          className={buttonClass({ variant: 'primary', size: 'sm' })}
        >
          Sign in
        </Link>
        <Link
          to="/register?next=%2Fsettings"
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          Create an account
        </Link>
      </div>
    </section>
  );
}

function GuestAccount() {
  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Your account</h2>
      <p className="text-sm text-muted">
        You're using openCook as a guest, on this device only. Sign up to keep
        your recipes, list and plan on any device; or sign in to an account you
        have and they'll be added to it.
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to="/register?next=%2Fsettings"
          className={buttonClass({ variant: 'primary', size: 'sm' })}
        >
          Sign up
        </Link>
        <Link
          to="/login?next=%2Fsettings"
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          Sign in
        </Link>
      </div>
    </section>
  );
}

function timeZones(current: string) {
  const zones = Intl.supportedValuesOf?.('timeZone') ?? [];
  return zones.includes(current) ? zones : [current, ...zones];
}

function Passkeys() {
  const { data: passkeys, refetch } = authClient.useListPasskeys();
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    setError(null);
    const result = await authClient.passkey.addPasskey({
      name: deviceName(),
    });
    if (result?.error)
      setError(result.error.message ?? 'Could not add passkey');
    refetch();
  };

  const remove = async (id: string) => {
    await authClient.passkey.deletePasskey({ id });
    refetch();
  };

  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Passkeys</h2>
      <p className="text-sm text-muted">
        Sign in with Face ID, Touch ID, Windows Hello or a security key instead
        of a password.
      </p>
      <FormError message={error} />
      <ul className="divide-y divide-border">
        {passkeys?.map((p) => (
          <li key={p.id} className="flex items-center justify-between py-2">
            <span>{p.name || 'Passkey'}</span>
            <Button
              variant="link"
              size="sm"
              danger

              onClick={() => remove(p.id)}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="w-full" onClick={add}>
        Add a passkey
      </Button>
    </section>
  );
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'iPhone or iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'This device';
}

function ChangePassword() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    setError(null);
    setDone(false);
    setBusy(true);
    const { error } = await authClient.changePassword({
      currentPassword: String(form.get('currentPassword')),
      newPassword: String(form.get('newPassword')),
      revokeOtherSessions: true,
    });
    setBusy(false);
    if (error) {
      setError(authErrorMessage(error, 'Could not change your password'));
      return;
    }
    formEl.reset();
    setDone(true);
  };

  return (
    <form onSubmit={onSubmit} className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Password</h2>
      <div>
        <Label htmlFor="currentPassword">Current password</Label>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div>
        <Label htmlFor="newPassword">New password</Label>
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
        />
      </div>
      <FormError message={error} />
      {done && (
        <p className="text-sm text-muted">
          Password changed. Other devices have been signed out.
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={busy}>
        Change password
      </Button>
    </form>
  );
}

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Match device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function Appearance() {
  const [theme, setTheme] = useTheme();
  return (
    <div>
      <p className="oc-label" id="appearance">
        Appearance
      </p>
      <div
        className="flex rounded-lg bg-surface-muted p-1 text-sm"
        role="group"
        aria-labelledby="appearance"
      >
        {THEMES.map((t) => (
          <button
            key={t.value}
            type="button"
            className={`flex-1 rounded-md px-3 py-1.5 ${
              theme === t.value
                ? 'bg-surface font-medium shadow-sm'
                : 'text-muted'
            }`}
            aria-pressed={theme === t.value}
            onClick={() => setTheme(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Link
        to="/design"
        className={cx(buttonClass({ variant: 'link', size: 'sm' }), 'mt-2')}
      >
        See the design system
      </Link>
    </div>
  );
}
