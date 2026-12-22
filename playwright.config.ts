import { defineConfig, devices } from '@playwright/test'

// E2E contra la app REAL: Chromium + la base de datos local (PGlite sobre IndexedDB). Sin servidor ni simulaciones.
// El build de pruebas (VITE_E2E=1) expone un gancho para sembrar datos; el build de producción no lo tiene.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', ...devices['Pixel 7'], viewport: { width: 360, height: 740 }, serviceWorkers: 'allow' },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    env: { VITE_E2E: '1' },
    url: 'http://localhost:4173', reuseExistingServer: true, timeout: 180_000,
  },
})
