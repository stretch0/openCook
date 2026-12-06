import { useQuery } from '@tanstack/react-query';
import { instanceInfoSchema, meSchema } from '@opencook/schemas';
import { api, ApiError } from './api';

export function useInstance() {
  return useQuery({
    queryKey: ['instance'],
    queryFn: () => api('/instance', instanceInfoSchema),
  });
}

/**
 * The server's own address, for links people share or paste elsewhere. The app
 * may be open at an older address that still works but shouldn't be handed out.
 */
export function useOrigin(): string {
  const { data } = useInstance();
  return data?.origin ?? window.location.origin;
}

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api('/me', meSchema);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
  });
}
