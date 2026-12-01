import { QueryClient } from '@tanstack/react-query';
import { cacheOwner, claimCache } from './cache';

function clientWith(data: Record<string, unknown>) {
  const client = new QueryClient();
  for (const [key, value] of Object.entries(data)) {
    client.setQueryData([key], value);
  }
  return client;
}
const keys = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .map((q) => q.queryKey[0]);

describe('the cache on the device', () => {
  beforeEach(() => localStorage.clear());

  it('keeps it for the person it belongs to', () => {
    const client = clientWith({ me: { id: 'ada' }, recipes: [1] });
    claimCache(client, 'ada');
    expect(cacheOwner()).toBe('ada');
    claimCache(client, 'ada');
    expect(keys(client)).toEqual(['me', 'recipes']);
  });

  it('empties it when someone else signs in, or nobody is', () => {
    const client = clientWith({ me: { id: 'bo' }, recipes: [1], list: {} });
    claimCache(client, 'ada');
    claimCache(client, 'bo');
    expect(keys(client)).toEqual(['me']);
    expect(cacheOwner()).toBe('bo');

    client.setQueryData(['recipes'], [2]);
    claimCache(client, null);
    expect(keys(client)).toEqual(['me']);
    expect(cacheOwner()).toBeNull();
  });
});
