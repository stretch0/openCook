import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import {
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

export function useFollow(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (follow: boolean) =>
      api(`/cooks/${id}/follow`, followStateSchema, {
        method: follow ? 'PUT' : 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cook'] });
      void queryClient.invalidateQueries({ queryKey: ['cooks'] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}
