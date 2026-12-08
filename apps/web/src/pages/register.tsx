import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { AuthCard, FormError } from '../components/auth-card';
import { authClient } from '../lib/auth-client';
import { authErrorMessage } from '../lib/auth-errors';
import { nextPath } from '../lib/next';
import { meSchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { useInstance, useMe } from '../lib/queries';
import { Button, buttonClass, Input, Label } from '@opencook/ui';

type SignUpInput = Parameters<typeof authClient.signUp.email>[0];

export function RegisterPage() {
  const { data: instance } = useInstance();
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me && !me.isAnonymous) {
    return <Navigate to={nextPath(location.search)} replace />;
  }
  // Nobody signs up on the demo: everyone shares one login.
  if (instance?.demo) return <Navigate to="/login" replace />;

  const guest = !!me?.isAnonymous;
  const needsSetup = !guest && (instance?.needsSetup ?? false);
  const needsInvite = !needsSetup && (instance?.inviteOnly ?? false);
  // Guests can sign up with a passkey alone; accounts start with a password.
  const passwordLogin = !guest || instance?.passwordLogin !== false;

  const done = async () => {
    await queryClient.invalidateQueries();
    navigate(nextPath(location.search), { replace: true });
  };

  /**
   * A guest signing up keeps their user, so everything they saved stays
   * put (POST /api/me/upgrade). With a passkey instead of a password, the
   * passkey is added to the guest first.
   */
  const upgrade = async (form: FormData, withPasskey: boolean) => {
    if (withPasskey) {
      if (!String(form.get('name')).trim() || !form.get('email')) {
        throw new Error('Give your name and email first.');
      }
      const added = await authClient.passkey.addPasskey({
        name: String(form.get('email')),
      });
      if (added?.error) {
        throw new Error(added.error.message ?? 'Could not add a passkey');
      }
    }
    await api('/me/upgrade', meSchema, {
      method: 'POST',
      body: JSON.stringify({
        name: String(form.get('name')),
        email: String(form.get('email')),
        ...(withPasskey ? {} : { password: String(form.get('password')) }),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        inviteCode: String(form.get('inviteCode') ?? '') || undefined,
      }),
    });
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const withPasskey =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
      'passkey';
    setBusy(true);
    setError(null);
    if (guest) {
      try {
        await upgrade(form, withPasskey);
      } catch (err) {
        setBusy(false);
        setError(
          err instanceof Error ? err.message : 'Could not create your account',
        );
        return;
      }
      setBusy(false);
      await done();
      return;
    }
    const { error } = await authClient.signUp.email({
      name: String(form.get('name')),
      email: String(form.get('email')),
      password: String(form.get('password')),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // Checked by the server when the instance is invite-only.
      inviteCode: form.get('inviteCode') || undefined,
    } as SignUpInput);
    setBusy(false);
    if (error) {
      setError(authErrorMessage(error, 'Could not create your account'));
      return;
    }
    await done();
  };

  return (
    <AuthCard
      title={
        needsSetup
          ? 'Set up openCook'
          : guest
            ? 'Sign up to keep your things'
            : 'Create your account'
      }
    >
      {guest && (
        <p className="text-sm text-muted">
          Everything you've saved as a guest stays with your new account, on any
          device you sign in on.
        </p>
      )}
      {needsSetup && (
        <p className="text-sm text-muted">
          This is a new instance. The first account becomes the administrator.
        </p>
      )}
      {!needsSetup && instance && (
        <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-muted">
          Your recipes will be stored on <strong>{instance.name}</strong>
          {instance.contact ? `, run by ${instance.contact}` : ''}. They're
          private unless you share them, but whoever runs a server can read
          what's stored on it.
        </p>
      )}
      <FormError message={error} />
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" autoComplete="name" required />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </div>
        {passwordLogin && (
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
        )}
        {needsInvite && (
          <div>
            <Label htmlFor="inviteCode">Invite code</Label>
            <Input
              id="inviteCode"
              name="inviteCode"
              defaultValue={params.get('invite') ?? ''}
              required
            />
          </div>
        )}
        {(passwordLogin || !guest) && (
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={busy}
          >
            {needsSetup ? 'Create admin account' : 'Create account'}
          </Button>
        )}
        {guest && (
          // No password needed: formNoValidate skips the password box.
          <Button
            type="submit"
            value="passkey"
            formNoValidate={passwordLogin}
            variant={passwordLogin ? 'secondary' : 'primary'}
            className="w-full"
            disabled={busy}
          >
            Sign up with a passkey
          </Button>
        )}
      </form>
      {!guest && (
        <p className="text-sm text-muted">
          You can add a passkey in Settings after signing up.
        </p>
      )}
      {!needsSetup && (
        <p className="text-center text-sm text-muted">
          Already have an account?{' '}
          <Link
            to={`/login${location.search}`}
            className={buttonClass({ variant: 'link' })}
          >
            Sign in
          </Link>
        </p>
      )}
    </AuthCard>
  );
}
