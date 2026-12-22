import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Served from https://deisling22.github.io/soundcombo/
  base: '/soundcombo/',
  worker: { format: 'es' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-192.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,wav}'] },
      manifest: {
        name: 'SoundCombo',
        short_name: 'SoundCombo',
        description: 'Motorsound passend zu deinem Tempo, für Rad und Lauf.',
        lang: 'de',
        display: 'standalone',
        background_color: '#0b57d8',
        theme_color: '#c4ebff',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
