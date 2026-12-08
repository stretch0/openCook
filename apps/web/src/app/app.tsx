import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { RemoteRecipePage } from '../pages/remote-recipe';
import { FormHint } from '../components/form-hint';
import { Layout } from '../components/layout';
import { UpdatePrompt } from '../components/update-prompt';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { claimCache, useCacheOwner } from '../lib/cache';
import { useListSync } from '../lib/list-sync';
import { useInstance, useMe } from '../lib/queries';
import { AdminPage } from '../pages/admin';
import { CollectionPage } from '../pages/collection';
import { ConnectPage } from '../pages/connect';
import { CookProfilePage } from '../pages/cook-profile';
import { DesignPage } from '../pages/design';
import { DiscoverPage } from '../pages/discover';
import { FollowersPage } from '../pages/followers';
import { FollowingPage } from '../pages/following';
import { JoinPage } from '../pages/join';
import { ListPage } from '../pages/list';
import { PantryPage } from '../pages/pantry';
import { PlanPage } from '../pages/plan';
import { RegularsPage } from '../pages/regulars';
import { ShopPage } from '../pages/shop';
import { LoginPage } from '../pages/login';
import { RecipePage } from '../pages/recipe';
import { RecipeEditPage } from '../pages/recipe-edit';
import { RecipesPage } from '../pages/recipes';
import { RegisterPage } from '../pages/register';
import { SettingsPage } from '../pages/settings';

/**
 * Who's using the app. Without a session the main screens still show, empty
 * until something is saved (which makes a guest: lib/api.ts), unless guests
 * are off, the instance isn't set up yet, or the page needs someone signed
 * in (`signIn`): then it's off to sign in, as before.
 */
function RequireUser({
  admin = false,
  signIn = false,
}: {
  admin?: boolean;
  signIn?: boolean;
}) {
  const { data: me, isPending, isFetching } = useMe();
  const { data: instance, isPending: instancePending } = useInstance();
  const location = useLocation();
  // Keeps and sends shopping-list changes made offline, from any page
  // (once: the admin pages sit inside another RequireUser).
  useListSync(admin ? undefined : me?.id);
  // The cache on the device is theirs alone (lib/cache.ts).
  const queryClient = useQueryClient();
  const known = isPending ? undefined : (me?.id ?? null);
  const owner = useCacheOwner();
  useEffect(() => {
    if (known !== undefined) claimCache(queryClient, known);
  }, [known, queryClient]);
  // Signed out, on an instance that lets anyone in as a guest: the pages
  // work without a session, so a refetch of who's signed in needn't hide them.
  const signedOutOk =
    !signIn && !!instance?.guestAccess && !instance.needsSetup;
  // Someone else's cached recipes never show, even for a moment.
  // Not signed in by the last answer: wait for a fresh one before sending
  // anyone to sign in.
  if (isPending || (!me && isFetching && !signedOutOk)) return <Splash />;
  if (me && owner !== null && owner !== me.id) {
    return <Splash />;
  }
  if (!me) {
    if (instancePending) return <Splash />;
    if (signedOutOk) return <Outlet />;
    // Come back here after signing in, e.g. to accept a household invite.
    const here = location.pathname + location.search;
    return (
      <Navigate
        to={here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`}
        replace
      />
    );
  }
  if (admin && me.role !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}

function Splash() {
  return (
    <div className="grid min-h-svh place-items-center text-muted">Loading…</div>
  );
}

export function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        {/* These need someone signed in. Connecting an assistant needs an
            account: the page asks guests to sign up. */}
        <Route element={<RequireUser signIn />}>
          <Route path="connect" element={<ConnectPage />} />
          <Route element={<Layout />}>
            <Route path="join/:code" element={<JoinPage />} />
          </Route>
        </Route>
        <Route element={<RequireUser />}>
          {/* Cooking happens on the recipe page now. */}
          <Route path="recipes/:id/cook" element={<CookRedirect />} />
          {/* Shopping mode: full screen, without the tabs. */}
          <Route path="list/shop" element={<ShopPage />} />
          <Route path="list/:listId/shop" element={<ShopPage />} />
          <Route element={<Layout />}>
            <Route index element={<RecipesPage />} />
            <Route path="discover" element={<DiscoverPage />} />
            <Route path="following" element={<FollowingPage />} />
            <Route path="followers" element={<FollowersPage />} />
            <Route path="cooks/:id" element={<CookProfilePage />} />
            <Route path="remote/:id" element={<RemoteRecipePage />} />
            <Route path="plan" element={<PlanPage />} />
            <Route path="pantry" element={<PantryPage />} />
            <Route path="list" element={<ListPage />} />
            <Route path="list/regulars" element={<RegularsPage />} />
            <Route path="list/:listId" element={<ListPage />} />
            <Route path="list/:listId/regulars" element={<RegularsPage />} />
            <Route path="recipes/new" element={<RecipeEditPage />} />
            <Route path="recipes/:id" element={<RecipePage />} />
            <Route path="recipes/:id/edit" element={<RecipeEditPage />} />
            <Route path="collections/:id" element={<CollectionPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="design" element={<DesignPage />} />
            <Route element={<RequireUser admin />}>
              <Route path="admin" element={<AdminPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <FormHint />
      <UpdatePrompt />
    </>
  );
}

export default App;

function CookRedirect() {
  const { id } = useParams();
  return <Navigate to={`/recipes/${id}`} replace />;
}
