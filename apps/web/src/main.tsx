import './zod-config';
// The heading typeface, bundled so it works offline (SIL Open Font Licence).
import '@fontsource-variable/fraunces';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/app';
import { onGuestStarted } from './lib/api';
import { CACHE_MAX_AGE, afterRestore, persistOptions } from './lib/cache';
import { registerListChanges } from './lib/list-sync';

const queryClient = new QueryClient({
  defaultOptions: {
    // Ask even when offline: the service worker has the last copy.
    // Kept as long as the saved copy on the device (lib/cache.ts), so what
    // was shown last time is shown at once and refreshed in the background.
    queries: {
      staleTime: 30_000,
      gcTime: CACHE_MAX_AGE,
      retry: 1,
      networkMode: 'offlineFirst',
    },
  },
});
// Before anything is restored, so saved changes know how to send.
registerListChanges(queryClient);
// Someone just became a guest (their first change, lib/api.ts): what's on
// screen was fetched signed out, so fetch it again as them.
onGuestStarted(() => void queryClient.invalidateQueries());
// Ask the browser rather than trusting the event: TanStack would otherwise
// assume it's online when the app opens without signal.
onlineManager.setEventListener((setOnline) => {
  const update = () => setOnline(navigator.onLine);
  update();
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
});

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={() => afterRestore(queryClient)}
    >
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </PersistQueryClientProvider>
  </StrictMode>,
);
