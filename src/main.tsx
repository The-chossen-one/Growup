import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { AuthProvider } from './features/auth/AuthContext';
import { registerOfflineServiceWorker, setOfflineQueryClient } from './lib/offlineCache';
import { isLikelyOfflineError } from './lib/offlineSync';
import './index.css';

if (typeof window !== 'undefined') {
  const savedTheme = window.localStorage.getItem('kychu-theme');
  const shouldUseDark =
    savedTheme === 'dark' ||
    (savedTheme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', shouldUseDark);
}

registerOfflineServiceWorker();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60 * 24,
      networkMode: 'online',
      retry: (failureCount, error) => {
        if (isLikelyOfflineError(error)) return false;
        return failureCount < 1;
      },
    },
    mutations: {
      networkMode: 'offlineFirst',
    },
  },
});

setOfflineQueryClient(queryClient);

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root mount element not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
