import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import {
  type CookMatch,
  type CookProfile,
  cookMatchSchema,
  cookProfileSchema,
  cookSchema,
  feedPageSchema,
  followStateSchema,
} from '@opencook/schemas';
import { api } from './api';

export function useCook(id: string | undefined) {
  return useQuery({
    queryKey: ['cook', id],
    queryFn: () => api(`/cooks/${id}`, cookProfileSchema),
    enabled: !!id,
  });
}

/** Cooks on this server by name or username; nothing until there's a query. */
export function useFindCooks(q: string) {
  return useQuery({
    queryKey: ['cooks', 'find', q],
    queryFn: () =>
      api(`/cooks?q=${encodeURIComponent(q)}`, z.array(cookMatchSchema)),
    enabled: q.length > 0,
    placeholderData: (previous) => previous,
  });
}

/** Who you follow on this server, with how many public recipes each has. */
export function useFollowing() {
  return useQuery({
    queryKey: ['cooks', 'me', 'following', 'counts'],
    queryFn: () => api('/cooks/me/following', z.array(cookMatchSchema)),
  });
}

/** Your own followers or the people you follow. */
export function useMyCooks(which: 'followers' | 'following', enabled = true) {
  return useQuery({
    queryKey: ['cooks', 'me', which],
    queryFn: () => api(`/cooks/me/${which}`, z.array(cookSchema)),
    enabled,
  });
}

/** Public recipes from the people you follow, a page at a time. */
export function useFeed(enabled = true) {
  return useInfiniteQuery({
    queryKey: ['feed'],
    queryFn: ({ pageParam }) =>
      api(
        `/cooks/feed${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`,
        feedPageSchema,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
  });
}

/**
 * Follows or unfollows. The answer goes straight into what's on screen (the
 * profile and any search results), and the mutation stays pending until
 * everything that depends on it has been fetched again, so the button can't
 * flip back and be tapped twice in between.
 */
export function useFollow(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (follow: boolean) =>
      api(`/cooks/${id}/follow`, followStateSchema, {
        method: follow ? 'PUT' : 'DELETE',
      }),
    onSuccess: async (state) => {
      queryClient.setQueryData<CookProfile>(
        ['cook', id],
        (p) =>
          p && {
            ...p,
            followedByMe: state.followedByMe,
            followers: state.followers,
          },
      );
      queryClient.setQueriesData<CookMatch[]>(
        { queryKey: ['cooks', 'find'] },
        (found) =>
          found?.map((c) =>
            c.id === id ? { ...c, followedByMe: state.followedByMe } : c,
          ),
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cook'] }),
        queryClient.invalidateQueries({ queryKey: ['cooks'] }),
        queryClient.invalidateQueries({ queryKey: ['feed'] }),
      ]);
    },
  });
}
