import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from './app';

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [false, () => undefined],
    updateServiceWorker: () => undefined,
  }),
}));

function respond(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

describe('App', () => {
  it('sends a new instance to admin setup', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.endsWith('/api/instance')
          ? respond({
              name: 'openCook',
              version: '0.0.1',
              inviteOnly: false,
              passwordLogin: true,
              contact: null,
              needsSetup: true,
              guestAccess: false,
              origin: 'http://localhost',
              photoSearch: false,
              demo: null,
            })
          : respond({ error: 'Unauthorized' }, 401),
      ),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Set up openCook')).toBeTruthy();
  });

  it('shows the recipe book to someone not signed in, with a way to sign in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.endsWith('/api/instance')) {
          return respond({
            name: 'openCook',
            version: '0.0.1',
            inviteOnly: false,
            passwordLogin: true,
            contact: null,
            needsSetup: false,
            guestAccess: true,
            origin: 'http://localhost',
            photoSearch: false,
            demo: null,
          });
        }
        if (url.includes('/api/recipes/facets')) {
          return respond({ meal: {}, main: {}, diet: {}, time: {} });
        }
        if (url.includes('/api/recipes') || url.includes('/api/collections')) {
          return respond([]);
        }
        return respond({ error: 'Unauthorized' }, 401);
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { name: 'Recipes' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
  });
});
