import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './features/auth/AuthContext';
import { registerOfflineServiceWorker, setOfflineQueryClient } from './lib/offlineCache';
import { isLikelyOfflineError } from './lib/offlineSync';
import { initThemeBeforeRender } from './lib/themeStudio';
import { applyWallpaperCssVars, loadWallpaperSettings } from './lib/wallpaperStore';
import './index.css';

initThemeBeforeRender();
applyWallpaperCssVars(loadWallpaperSettings());

registerOfflineServiceWorker();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60_000,
      gcTime: 1000 * 60 * 60 * 24,
      networkMode: 'online',
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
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
    <ErrorBoundary fullScreen>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);
