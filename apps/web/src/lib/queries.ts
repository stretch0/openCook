import { useQuery } from '@tanstack/react-query';
import { instanceInfoSchema, meSchema } from '@opencook/schemas';
import { api, ApiError, setSignedIn } from './api';

export function useInstance() {
  return useQuery({
    queryKey: ['instance'],
    queryFn: () => api('/instance', instanceInfoSchema),
  });
}

/**
 * The signed-in user, or null when signed out. A guest (`isAnonymous`) is
 * signed in: they've saved something, but have no account yet.
 */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const me = await api('/me', meSchema);
        setSignedIn(true);
        return me;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          setSignedIn(false);
          return null;
        }
        throw e;
      }
    },
  });
}

/** A real account: signed in, and not a guest. */
export function useAccount() {
  const me = useMe();
  return { ...me, data: me.data && !me.data.isAnonymous ? me.data : null };
}
