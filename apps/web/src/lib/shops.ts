import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { sectionSchema, shopSchema, shopsSchema } from '@opencook/schemas';
import { api } from './api';

const json = (body: unknown) => JSON.stringify(body);

/** Sections and shops change how every list is sorted, so refetch them. */
function useRefreshLists() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['list'] });
}

export function useAddSection() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (name: string) =>
      api('/sections', sectionSchema, {
        method: 'POST',
        body: json({ name }),
      }),
    onSettled: refresh,
  });
}

export function useRenameSection() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: ({ key, name }: { key: string; name: string }) =>
      api(`/sections/${key}`, sectionSchema, {
        method: 'PATCH',
        body: json({ name }),
      }),
    onSettled: refresh,
  });
}

export function useRemoveSection() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (key: string) =>
      api(`/sections/${key}`, z.undefined(), { method: 'DELETE' }),
    onSettled: refresh,
  });
}

/** Saves the order for a shop, or the household's usual order (no shop). */
export function useSaveSectionOrder(shopId: string | null) {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (order: string[]) =>
      shopId
        ? api(`/shops/${shopId}`, shopSchema, {
            method: 'PATCH',
            body: json({ order }),
          })
        : api('/household/aisles', z.object({ order: z.array(z.string()) }), {
            method: 'PUT',
            body: json({ order }),
          }),
    onSuccess: refresh,
  });
}

export function useAddShop() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (name: string) =>
      api('/shops', shopSchema, { method: 'POST', body: json({ name }) }),
    onSettled: refresh,
  });
}

export function useRenameShop() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api(`/shops/${id}`, shopSchema, {
        method: 'PATCH',
        body: json({ name }),
      }),
    onSettled: refresh,
  });
}

export function useRemoveShop() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/shops/${id}`, z.undefined(), { method: 'DELETE' }),
    onSettled: refresh,
  });
}

/** Which shop this person is shopping at; null for the usual order. */
export function usePickShop() {
  const refresh = useRefreshLists();
  return useMutation({
    mutationFn: (shopId: string | null) =>
      api('/shops/current', shopsSchema, {
        method: 'PUT',
        body: json({ shopId }),
      }),
    onSettled: refresh,
  });
}
