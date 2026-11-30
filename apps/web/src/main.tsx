import './zod-config';
// The heading typeface, bundled so it works offline (SIL Open Font Licence).
import '@fontsource-variable/fraunces';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import { StrictMode } from 'react';
import * as ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './app/app';
import { registerListChanges } from './lib/list-sync';

const queryClient = new QueryClient({
  defaultOptions: {
    // Ask even when offline: the service worker has the last copy.
    queries: { staleTime: 30_000, retry: 1, networkMode: 'offlineFirst' },
  },
});
// Before anything is restored, so saved changes know how to send.
registerListChanges(queryClient);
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
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
