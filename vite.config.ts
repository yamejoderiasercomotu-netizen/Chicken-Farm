/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    // La CSP de index.html bloquearía el cliente de desarrollo (HMR) y el acceso por IP de la red local: solo se aplica en el build.
    { name: 'dev-no-csp', apply: 'serve', transformIndexHtml: (html: string) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, '') },
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // PGlite (Postgres en WebAssembly) pesa ~16 MB: se precachea para que la app abra sin conexión.
      workbox: { maximumFileSizeToCacheInBytes: 30 * 1024 * 1024, globPatterns: ['**/*.{js,css,html,svg,png,wasm,data}'] },
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      manifest: {
        name: 'Chicken Farm Manager',
        short_name: 'Gallinero',
        description: 'Gestión integral de gallineros: huevos, pienso, cama y compost.',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f1e4',
        theme_color: '#4a5d23',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-') || id.includes('node_modules/victory-vendor')) return 'charts'
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react-router') || id.includes('node_modules/@tanstack')) return 'framework'
        },
      },
    },
  },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  worker: { format: 'es' },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 120_000 },
})
