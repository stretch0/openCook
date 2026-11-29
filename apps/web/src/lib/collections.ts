import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  type Collection,
  type CreateCollection,
  collectionSchema,
  collectionSummarySchema,
} from '@opencook/schemas';
import { api } from './api';

const json = (body: unknown) => JSON.stringify(body);

/** The viewer's collections; with a recipe id, also which hold it. */
export function useCollections(recipeId?: string) {
  return useQuery({
    queryKey: ['collections', recipeId ?? null],
    queryFn: () =>
      api(
        `/collections${recipeId ? `?recipe=${encodeURIComponent(recipeId)}` : ''}`,
        z.array(collectionSummarySchema),
      ),
  });
}

export function useCollection(id: string | undefined) {
  return useQuery({
    queryKey: ['collection', id],
    queryFn: () => api(`/collections/${id}`, collectionSchema),
    enabled: !!id,
  });
}

function useSaved() {
  const queryClient = useQueryClient();
  return (collection?: Collection) => {
    if (collection) {
      queryClient.setQueryData(['collection', collection.id], collection);
    }
    void queryClient.invalidateQueries({ queryKey: ['collections'] });
  };
}

export function useCreateCollection() {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: CreateCollection) =>
      api('/collections', collectionSchema, {
        method: 'POST',
        body: json(body),
      }),
    onSuccess: saved,
  });
}

export function useRenameCollection(id: string) {
  const saved = useSaved();
  return useMutation({
    mutationFn: (name: string) =>
      api(`/collections/${id}`, collectionSchema, {
        method: 'PATCH',
        body: json({ name }),
      }),
    onSuccess: saved,
  });
}

export function useDeleteCollection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/collections/${id}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ['collection', id] });
      void queryClient.invalidateQueries({ queryKey: ['collections'] });
    },
  });
}

/** Puts a recipe in a collection, or takes it out. */
export function useToggleInCollection() {
  const saved = useSaved();
  return useMutation({
    mutationFn: ({
      id,
      recipeId,
      add,
    }: {
      id: string;
      recipeId: string;
      add: boolean;
    }) =>
      add
        ? api(`/collections/${id}/recipes`, collectionSchema, {
            method: 'POST',
            body: json({ recipeId }),
          })
        : api(
            `/collections/${id}/recipes/${encodeURIComponent(recipeId)}`,
            collectionSchema,
            { method: 'DELETE' },
          ),
    onSuccess: saved,
  });
}

/** Saves a new order, showing it straight away. */
export function useReorderCollection(id: string) {
  const queryClient = useQueryClient();
  const saved = useSaved();
  const key = ['collection', id];
  return useMutation({
    mutationFn: (recipeIds: string[]) =>
      api(`/collections/${id}/order`, collectionSchema, {
        method: 'PUT',
        body: json({ recipeIds }),
      }),
    onMutate: async (recipeIds) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Collection>(key);
      if (before) {
        const byId = new Map(before.recipes.map((r) => [r.id, r]));
        queryClient.setQueryData<Collection>(key, {
          ...before,
          recipes: recipeIds.flatMap((r) => byId.get(r) ?? []),
        });
      }
      return { before };
    },
    onError: (_e, _v, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSuccess: saved,
  });
}
