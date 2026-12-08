import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { z } from 'zod';
import {
  type ListEntry,
  type RecipeToList,
  addedListItemSchema,
  householdInviteSchema,
  householdSchema,
  invitePreviewSchema,
  itemSchema,
  shoppingListSchema,
  shoppingListSummarySchema,
} from '@opencook/schemas';
import { api } from './api';
import { applyChanges } from './list-queue';
import { useMe } from './queries';
import { useWaitingChanges } from './list-sync';

const json = (body: unknown) => JSON.stringify(body);

export function useLists() {
  return useQuery({
    queryKey: ['lists'],
    queryFn: () => api('/lists', z.array(shoppingListSummarySchema)),
  });
}

/**
 * A list as it will be once changes waiting to sync arrive (see
 * list-sync.ts), so changes made offline show at once and after a restart.
 */
export function useShoppingList(listId: string) {
  const query = useQuery({
    queryKey: ['list', listId],
    queryFn: () => api(`/lists/${listId}`, shoppingListSchema),
  });
  const { changes, lines } = useWaitingChanges();
  const data = useMemo(
    () => query.data && applyChanges(query.data, changes, listId, lines),
    [query.data, changes, listId, lines],
  );
  return { ...query, data };
}

/**
 * Refetches the list whenever anyone who can see it changes it, so a
 * partner's ticks show up straight away. EventSource reconnects by itself.
 * Only once there's a session (a guest's or an account's): before that the
 * list is empty and nobody else can change it.
 */
export function useLiveList(listId: string) {
  const queryClient = useQueryClient();
  const userId = useMe().data?.id;
  useEffect(() => {
    if (typeof EventSource === 'undefined' || !userId) return;
    const source = new EventSource(`/api/lists/${listId}/events`, {
      withCredentials: true,
    });
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['list', listId] });
      void queryClient.invalidateQueries({ queryKey: ['lists'] });
    };
    source.addEventListener('changed', refresh);
    // After a dropped connection, catch up on anything missed.
    source.addEventListener('ready', refresh);
    return () => source.close();
  }, [listId, queryClient, userId]);
}

function useRefresh(listId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['list', listId] }),
      queryClient.invalidateQueries({ queryKey: ['lists'] }),
    ]);
}

export function useAddToList(listId: string) {
  const refresh = useRefresh(listId);
  return useMutation({
    mutationFn: (items: ListEntry[]) =>
      api(`/lists/${listId}/items`, z.array(addedListItemSchema), {
        method: 'POST',
        body: json({ items }),
      }),
    onSettled: refresh,
  });
}

export function useCreateList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api('/lists', shoppingListSummarySchema, {
        method: 'POST',
        body: json({ name }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lists'] }),
  });
}

/** Shares a named list with the household, or makes it private again. */
export function useListSharing(listId: string) {
  const refresh = useRefresh(listId);
  return useMutation({
    mutationFn: (shared: boolean) =>
      api(`/lists/${listId}`, shoppingListSchema, {
        method: 'PATCH',
        body: json({ shared }),
      }),
    onSuccess: refresh,
  });
}

export function useDeleteList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/lists/${id}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lists'] }),
  });
}

export function useMergeItems(listId: string) {
  const refresh = useRefresh(listId);
  return useMutation({
    mutationFn: (body: { from: string; into: string }) =>
      api('/items/merge', itemSchema, { method: 'POST', body: json(body) }),
    onSettled: refresh,
  });
}

export function useRecipeToList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recipeId, ...body }: RecipeToList & { recipeId: string }) =>
      api(`/recipes/${recipeId}/to-list`, z.array(addedListItemSchema), {
        method: 'POST',
        body: json(body),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['list'] }),
  });
}

export function useHousehold() {
  return useQuery({
    queryKey: ['household'],
    queryFn: () => api('/household', householdSchema),
  });
}

export function useRenameHousehold() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api('/household', householdSchema, {
        method: 'PATCH',
        body: json({ name }),
      }),
    onSuccess: (h) => queryClient.setQueryData(['household'], h),
  });
}

export function createHouseholdInvite() {
  return api('/household/invites', householdInviteSchema, { method: 'POST' });
}

export function useInvitePreview(code: string) {
  return useQuery({
    queryKey: ['invite', code],
    queryFn: () =>
      api(
        `/household/invites/${encodeURIComponent(code)}`,
        invitePreviewSchema,
      ),
    retry: false,
  });
}

/** Joining or leaving changes everything the household shares. */
export function useHouseholdChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { code: string } | 'leave') =>
      body === 'leave'
        ? api('/household/leave', householdSchema, { method: 'POST' })
        : api('/household/join', householdSchema, {
            method: 'POST',
            body: json(body),
          }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useSaveAisleOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (order: string[]) =>
      api('/household/aisles', z.object({ order: z.array(z.string()) }), {
        method: 'PUT',
        body: json({ order }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['list'] }),
  });
}
