import { expect, test } from '@playwright/test'
import { openApp, SEED, sql } from './helpers'

test('la app arranca desde cero sin conexión (service worker) y conserva los datos', async ({ page, context }) => {
  await openApp(page)
  await sql(page, SEED)
  // El service worker precachea la app y la base de datos (~16 MB) en la primera visita.
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await expect.poll(async () => page.evaluate(async () => (await caches.keys()).length), { timeout: 60_000 }).toBeGreaterThan(0)
  await expect.poll(async () => page.evaluate(async () => { const c = await caches.keys(); const n = await Promise.all(c.map(async (k) => (await (await caches.open(k)).keys()).length)); return n.reduce((a, b) => a + b, 0) }), { timeout: 60_000 }).toBeGreaterThan(5)
  await page.reload() // el SW ya controla la página
  await page.evaluate(async () => { await navigator.serviceWorker.ready })

  await context.setOffline(true)
  await page.goto('/huevos')
  await expect(page.getByRole('heading', { name: 'Huevos' })).toBeVisible({ timeout: 90_000 })
  await page.getByRole('spinbutton', { name: 'Recogidos' }).fill('9')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado.')).toBeVisible()
  await page.goto('/gallinas')
  await expect(page.getByText('Gallinero principal').first()).toBeVisible({ timeout: 30_000 })
})
