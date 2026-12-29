import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  base: './', // relative links, so the built game runs from any folder
  build: { chunkSizeWarningLimit: 1500 }, // three.js is big
  server: {
    allowedHosts: ['.ngrok-free.app'], // leading dot = any ngrok subdomain
  },
})
