import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        // three.js bundle + .glb models are large; precache them for offline play.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,glb,gltf}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024, // crew.glb is ~2.7MB
      },
      manifest: {
        name: 'Sunset Circuit',
        short_name: 'Sunset Circuit',
        description: 'Sunset Circuit racing game',
        theme_color: '#b8100c',
        background_color: '#6b3a44',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  base: './', // relative links, so the built game runs from any folder
  build: { chunkSizeWarningLimit: 1500 }, // three.js is big
  server: {
    allowedHosts: ['.ngrok-free.app'], // leading dot = any ngrok subdomain
  },
  preview: {
    allowedHosts: ['.ngrok-free.app'], // serve the built PWA over an HTTPS tunnel
  },
})
