import { expect, test } from '@playwright/test'
import { openApp, SEED, sql } from './helpers'

test('copia de seguridad: exportar, borrar datos, restaurar y recuperarlos', async ({ page }) => {
  await openApp(page)
  await sql(page, SEED)
  await page.goto('/gallinas')
  await expect(page.getByText('Gallinero principal').first()).toBeVisible({ timeout: 30_000 })

  await page.goto('/copia')
  await expect(page.getByText(/solo en este dispositivo/)).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar copia' }).click()])
  expect(download.suggestedFilename()).toMatch(/^copia-gallinero-\d{4}-\d{2}-\d{2}\.tar\.gz$/)
  const path = await download.path()
  await expect(page.getByText(/Copia descargada/)).toBeVisible()

  // Se pierden los datos…
  await sql(page, `delete from chicken_groups;`)
  await page.goto('/gallinas')
  await expect(page.getByText('Gallinero principal')).toHaveCount(0)

  // …y se restauran desde el archivo
  await page.goto('/copia')
  page.once('dialog', (d) => { d.accept().catch(() => {}) })
  await page.getByLabel('Archivo de copia').setInputFiles(path)
  await expect(page).toHaveURL(/localhost:4173\/$/, { timeout: 90_000 }) // tras restaurar, la app vuelve al inicio
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 90_000 })
  await page.goto('/gallinas')
  await expect(page.getByText('Gallinero principal').first()).toBeVisible({ timeout: 60_000 })
})

test('un archivo que no es una copia se rechaza sin tocar los datos', async ({ page }) => {
  await openApp(page)
  await sql(page, SEED)
  await page.goto('/copia')
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'basura.tar.gz', mimeType: 'application/gzip', buffer: Buffer.from('esto no es una copia') })
  await expect(page.getByText(/no es una copia válida/)).toBeVisible({ timeout: 60_000 })
  await page.goto('/gallinas')
  await expect(page.getByText('Gallinero principal').first()).toBeVisible({ timeout: 30_000 })
})

test('una segunda pestaña no puede abrir la misma base (evita corromper los datos)', async ({ page, context }) => {
  await openApp(page)
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.getByText(/ya está abierta en otra pestaña/)).toBeVisible({ timeout: 60_000 })
})
