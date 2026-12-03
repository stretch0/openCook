import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthCard, FormError } from '../components/auth-card';
import { authClient } from '../lib/auth-client';
import { authErrorMessage } from '../lib/auth-errors';
import { nextPath } from '../lib/next';
import { useInstance, useMe } from '../lib/queries';
import { Button, buttonClass, Input, Label } from '@opencook/ui';

export function LoginPage() {
  const { data: instance } = useInstance();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A guest can sign in to an account they have: what they saved joins it.
  if (me && !me.isAnonymous) {
    return <Navigate to={nextPath(location.search)} replace />;
  }
  if (instance?.needsSetup) return <Navigate to="/register" replace />;

  const signedIn = async () => {
    await queryClient.invalidateQueries({ queryKey: ['me'] });
    navigate(nextPath(location.search), { replace: true });
  };

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(form.get('email')),
      password: String(form.get('password')),
    });
    setBusy(false);
    if (error) setError(authErrorMessage(error, 'Could not sign in'));
    else await signedIn();
  };

  const onPasskey = async () => {
    setError(null);
    const result = await authClient.signIn.passkey();
    if (result?.error)
      setError(authErrorMessage(result.error, 'Passkey sign-in failed'));
    else await signedIn();
  };

  return (
    <AuthCard title={`Sign in to ${instance?.name ?? 'openCook'}`}>
      <FormError message={error} />
      {me?.isAnonymous && (
        <p className="text-sm text-muted">
          What you've saved as a guest will be added to your account.
        </p>
      )}
      {instance?.demo ? (
        <DemoSignIn
          login={instance.demo}
          // Not straight back in after choosing to sign out.
          auto={!(location.state as { signedOut?: boolean } | null)?.signedOut}
          onSignedIn={signedIn}
        />
      ) : (
        <DefaultSignIn
          passwordLogin={instance?.passwordLogin !== false}
          busy={busy}
          onPasskey={onPasskey}
          onSubmit={onSubmit}
        />
      )}
    </AuthCard>
  );
}

/**
 * The demo signs visitors in as Sam straight away: everyone shares that
 * login. The button is there if it didn't work, or after signing out.
 */
function DemoSignIn({
  login,
  auto,
  onSignedIn,
}: {
  login: { email: string; password: string };
  auto: boolean;
  onSignedIn: () => Promise<void>;
}) {
  const signIn = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.email(login);
      if (error) throw new Error(authErrorMessage(error, 'Could not sign in'));
    },
    onSuccess: onSignedIn,
  });
  const started = useRef(false);
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    signIn.mutate();
  }, [auto, signIn]);

  if (auto && !signIn.isError) {
    return <p className="text-center text-muted">Opening the demo…</p>;
  }
  return (
    <div className="space-y-3">
      <FormError message={signIn.error?.message ?? null} />
      <p className="text-sm text-muted">
        This is a demo. Sign in as Sam, who cooks for a household of two, and
        look around: recipes, this week's plan, the shared shopping list.
        Everyone shares this login, and it all resets every night.
      </p>
      <Button
        variant="primary"
        className="w-full"
        onClick={() => signIn.mutate()}
        disabled={signIn.isPending}
      >
        Try the demo
      </Button>
    </div>
  );
}

function DefaultSignIn({
  passwordLogin,
  busy,
  onPasskey,
  onSubmit,
}: {
  passwordLogin: boolean;
  busy: boolean;
  onPasskey: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const { search } = useLocation();
  return (
    <>
      <Button variant="primary" className="w-full" onClick={onPasskey}>
        Sign in with a passkey
      </Button>
      {passwordLogin && (
        <>
          <div className="flex items-center gap-3 text-xs uppercase text-muted">
            <span className="h-px flex-1 bg-surface-muted" />
            or
            <span className="h-px flex-1 bg-surface-muted" />
          </div>
          <form onSubmit={onSubmit} className="space-y-3">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username webauthn"
                required
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              className="w-full"
              disabled={busy}
            >
              Sign in with password
            </Button>
          </form>
        </>
      )}
      <p className="text-center text-sm text-muted">
        New here?{' '}
        <Link
          to={`/register${search}`}
          className={buttonClass({ variant: 'link' })}
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
