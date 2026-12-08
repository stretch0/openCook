import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useInstance, useMe } from '../lib/queries';
import { buttonClass, cx, Icon, Tag } from '@opencook/ui';

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium ${
    isActive ? 'text-accent-text' : 'text-muted'
  }`;

export function Layout() {
  const { data: instance } = useInstance();
  const { data: me, isPending } = useMe();
  const account = me && !me.isAnonymous ? me : null;
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const signInLink =
    here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`;
  return (
    <div className="mx-auto flex min-h-svh max-w-2xl flex-col">
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-bg/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
        <Link
          to="/"
          className="flex items-center gap-2"
          aria-label="openCook home"
        >
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <span className="text-xl font-semibold">openCook</span>
        </Link>
        {instance?.demo ? (
          <Tag className="ml-auto">Demo · resets nightly</Tag>
        ) : (
          instance &&
          instance.name !== 'openCook' && (
            <span className="ml-auto text-sm text-muted">{instance.name}</span>
          )
        )}
        {!isPending && !account && (
          <Link
            to={signInLink}
            className={cx(
              buttonClass({ variant: 'link', size: 'sm' }),
              !instance?.demo && instance?.name === 'openCook' && 'ml-auto',
            )}
          >
            Sign in
          </Link>
        )}
      </header>
      {me?.isAnonymous && (
        <aside
          aria-label="Guest"
          className="border-b border-border bg-surface-muted px-4 py-2 text-sm"
        >
          You're using openCook as a guest —{' '}
          <Link
            to={`/register?next=${encodeURIComponent(here)}`}
            className={buttonClass({ variant: 'link', size: 'sm' })}
          >
            sign up
          </Link>{' '}
          to keep your things on any device.
        </aside>
      )}
      <main className="flex-1 space-y-4 px-4 py-4 pb-24">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-2xl">
          <NavLink to="/" end className={tabClass}>
            <Icon name="recipes" />
            Recipes
          </NavLink>
          <NavLink to="/plan" className={tabClass}>
            <Icon name="plan" />
            Plan
          </NavLink>
          <NavLink to="/list" className={tabClass}>
            <Icon name="list" />
            List
          </NavLink>
          <NavLink to="/discover" className={tabClass}>
            <Icon name="discover" />
            Discover
          </NavLink>
          <NavLink to="/settings" className={tabClass}>
            <Icon name="settings" />
            Settings
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
