import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function offlineServiceWorkerPlugin(): Plugin {
  return {
    name: 'novalife-offline-sw-precache',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assetsDir = path.join(distDir, 'assets');
      const assetUrls = fs.existsSync(assetsDir)
        ? fs
            .readdirSync(assetsDir)
            .filter((file) => !file.endsWith('.map'))
            .sort()
            .map((file) => `/assets/${file}`)
        : [];

      const precacheUrls = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-512.png', ...assetUrls];
      const hash = crypto
        .createHash('sha256')
        .update(precacheUrls.join('|'))
        .digest('hex')
        .slice(0, 10);
      const version = `novalife-shell-${hash}`;

      const raw = fs.readFileSync(swPath, 'utf8');
      const updated = raw
        .replace('__NOVALIFE_SW_VERSION__', version)
        .replace(
          /\/\*__NOVALIFE_PRECACHE_URLS__\*\/\s*\[[^\]]*\]/,
          JSON.stringify(precacheUrls),
        );
      fs.writeFileSync(swPath, updated, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineServiceWorkerPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)/ },
            { name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'vendor-query', test: /node_modules[\\/]@tanstack[\\/]/ },
            { name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
