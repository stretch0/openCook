/// <reference types='vitest' />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

// The API's port in development; set PORT to move both off 3000.
const api = `http://localhost:${process.env['PORT'] ?? 3000}`;

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/web',
  server: {
    port: 4200,
    host: 'localhost',
    // The API runs separately in development; see README.
    proxy: { '/api': api },
  },
  preview: {
    port: 4200,
    host: 'localhost',
    proxy: { '/api': api },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'openCook',
        short_name: 'openCook',
        description:
          'Your self-hosted recipe book: scale, cook and share recipes, with an AI assistant if you like.',
        theme_color: '#3e6b4e',
        background_color: '#1a1f1b',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html}'],
        // Timer notifications: show them, and open the recipe when tapped.
        importScripts: ['push-sw.js'],
        navigateFallback: '/index.html',
        // Server routes, not pages: the API, MCP, OAuth and discovery.
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/mcp/,
          /^\/oauth\//,
          /^\/\.well-known\//,
          // Shared recipe pages, rendered by the server.
          /^\/r\//,
          // The fediverse: actors, inboxes, profiles and NodeInfo.
          /^\/ap\//,
          /^\/@/,
          /^\/nodeinfo\//,
        ],
        runtimeCaching: [
          {
            // Recipe photos never change once uploaded.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/images/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 300, maxAgeSeconds: 90 * 24 * 3600 },
            },
          },
          {
            // Show the last data we saw when offline. Auth is never cached.
            urlPattern: ({ url, request }) =>
              url.pathname.startsWith('/api/') &&
              !url.pathname.startsWith('/api/auth/') &&
              // Live list updates are a stream, never something to cache.
              !url.pathname.endsWith('/events') &&
              // Recipe downloads are large and must be fresh.
              !url.pathname.startsWith('/api/transfer/') &&
              request.method === 'GET',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 3600 },
            },
          },
        ],
      },
    }),
    nxReadySignal(),
  ],
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: 'web',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
