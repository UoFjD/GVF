import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { compression } from 'vite-plugin-compression2';
import { constants as zlibConstants } from 'node:zlib';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'packs/**/*.json'],
      manifest: {
        name: 'GVF',
        short_name: 'GVF',
        description:
          'Read The Count of Monte Cristo while building GRE Verbal precision.',
        theme_color: '#1e1d1b',
        background_color: '#1e1d1b',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,json}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
    compression({
      algorithms: [
        [
          'brotliCompress',
          {
            params: {
              [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
            },
          },
        ],
      ],
      include: /\.(js|css|html|svg|json)$/,
      threshold: 256,
      deleteOriginalAssets: false,
    }),
  ],
});
