import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import {
  type CookedInput,
  type RecipeInput,
  type RecipeListQuery,
  type UpdateRecipe,
  type Visibility,
  cookLogEntrySchema,
  imageSchema,
  importResultSchema,
  itemPreviewSchema,
  itemSchema,
  photoSearchResultSchema,
  recipeFacetCountsSchema,
  recipeSchema,
  recipeSummarySchema,
} from '@opencook/schemas';
import { api } from './api';

const json = (body: unknown) => JSON.stringify(body);

export function useRecipes(query: RecipeListQuery) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return useQuery({
    queryKey: ['recipes', query],
    queryFn: () => api(`/recipes?${params}`, z.array(recipeSummarySchema)),
    placeholderData: keepPreviousData,
  });
}

/** How many of your recipes each filter would show. */
export function useFacetCounts() {
  return useQuery({
    queryKey: ['recipes', 'facets'],
    queryFn: () => api('/recipes/facets', recipeFacetCountsSchema),
  });
}

export function useTags() {
  return useQuery({
    queryKey: ['recipes', 'tags'],
    queryFn: () =>
      api(
        '/recipes/tags',
        z.array(z.object({ tag: z.string(), count: z.number() })),
      ),
  });
}

export function useRecipe(id: string | undefined) {
  return useQuery({
    queryKey: ['recipe', id],
    queryFn: () => api(`/recipes/${id}`, recipeSchema),
    enabled: !!id,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return (id?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['recipes'] });
    if (id) void queryClient.invalidateQueries({ queryKey: ['recipe', id] });
  };
}

export function useSaveRecipe(id?: string) {
  const invalidate = useInvalidate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RecipeInput | UpdateRecipe) =>
      id
        ? api(`/recipes/${id}`, recipeSchema, {
            method: 'PUT',
            body: json(body),
          })
        : api('/recipes', recipeSchema, { method: 'POST', body: json(body) }),
    onSuccess: (recipe) => {
      queryClient.setQueryData(['recipe', recipe.id], recipe);
      invalidate();
    },
  });
}

export function useDeleteRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/recipes/${id}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: () => invalidate(),
  });
}

export function useForkRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api(`/recipes/${id}/fork`, recipeSchema, { method: 'POST' }),
    onSuccess: () => invalidate(),
  });
}

export function useSaveNote(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (text: string) =>
      api(`/recipes/${id}/note`, z.object({ note: z.string().nullable() }), {
        method: 'PUT',
        body: json({ text }),
      }),
    onSuccess: () => invalidate(id),
  });
}

export function useLogCooked(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (body: CookedInput) =>
      api(`/recipes/${id}/cooked`, cookLogEntrySchema, {
        method: 'POST',
        body: json(body),
      }),
    onSuccess: () => invalidate(id),
  });
}

export function importRecipe(url: string) {
  return api('/recipes/import', importResultSchema, {
    method: 'POST',
    body: json({ url }),
  });
}

export function uploadImage(file: File) {
  const body = new FormData();
  body.append('file', file);
  return api('/images', imageSchema, { method: 'POST', body });
}

/** Searches the photo library (only offered when the server has a key). */
export function usePhotoSearch(q: string, page: number) {
  return useQuery({
    queryKey: ['photos', q, page],
    queryFn: () =>
      api(
        `/photos/search?${new URLSearchParams({ q, page: String(page) })}`,
        photoSearchResultSchema,
      ),
    enabled: q.trim().length > 0,
    placeholderData: keepPreviousData,
    staleTime: 10 * 60_000,
  });
}

/** Keeps a copy of a library photo on this server, ready to use. */
export function keepLibraryPhoto(id: string) {
  return api('/photos/use', imageSchema, {
    method: 'POST',
    body: json({ provider: 'pexels', id }),
  });
}

/** Changes just a recipe's photo. */
export function useSetRecipeImage(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (imageId: string | null) =>
      api(`/recipes/${id}/image`, recipeSchema, {
        method: 'PUT',
        body: json({ imageId }),
      }),
    onSuccess: () => invalidate(id),
  });
}

/** Changes who can open a recipe. */
export function useSetVisibility(id: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (visibility: Visibility) =>
      api(`/recipes/${id}/visibility`, recipeSchema, {
        method: 'PUT',
        body: json({ visibility }),
      }),
    onSuccess: () => invalidate(id),
  });
}

export function useItemSuggestions(text: string) {
  return useQuery({
    queryKey: ['items', text],
    queryFn: () =>
      api(`/items?q=${encodeURIComponent(text)}`, z.array(itemSchema)),
    enabled: text.trim().length >= 2,
    staleTime: 60_000,
  });
}

/** What ingredient names would shop as, for the editor's hints. */
export function useItemPreview(names: string[]) {
  const unique = [...new Set(names)].sort();
  return useQuery({
    queryKey: ['item-preview', unique],
    queryFn: () =>
      api('/items/preview', z.array(itemPreviewSchema), {
        method: 'POST',
        body: json({ names: unique.slice(0, 200) }),
        // Typing a recipe doesn't make anyone a guest; saving it does.
        readOnly: true,
      }),
    enabled: unique.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
