import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  recipeSchema,
  remoteCookSchema,
  remoteRecipeSchema,
} from '@opencook/schemas';
import { api } from './api';

const body = (ref: string) => JSON.stringify({ ref });

/** Finds a cook on another server by handle (@name@server) or link. */
export function useLookupCook() {
  return useMutation({
    mutationFn: (ref: string) =>
      api('/remote/lookup', remoteCookSchema, {
        method: 'POST',
        body: body(ref),
      }),
  });
}

/** The cooks on other servers you follow, or asked to. */
export function useRemoteFollowing() {
  return useQuery({
    queryKey: ['remote', 'following'],
    queryFn: () => api('/remote/following', z.array(remoteCookSchema)),
  });
}

export function useFollowRemote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ uri, follow }: { uri: string; follow: boolean }) =>
      api('/remote/follow', remoteCookSchema.nullable(), {
        method: follow ? 'PUT' : 'DELETE',
        body: body(uri),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['remote'] });
      void queryClient.invalidateQueries({ queryKey: ['feed'] });
    },
  });
}

export function useRemoteRecipe(id: string | undefined) {
  return useQuery({
    queryKey: ['remote', 'recipe', id],
    queryFn: () => api(`/remote/recipes/${id}`, remoteRecipeSchema),
    enabled: !!id,
  });
}

/** Copies a recipe from another server into your own book. */
export function useCopyRemote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/remote/recipes/${id}/copy`, recipeSchema, { method: 'POST' }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}
