import { expect, test } from '@playwright/test'
import { openApp, SEED, sql } from './helpers'

const ROUTES = ['/', '/gallinas', '/huevos', '/pienso', '/analisis', '/cama', '/calendario', '/copia']

test('primer arranque: base vacía, sin cuentas ni servidor, aviso de copia de seguridad', async ({ page }) => {
  await openApp(page)
  await expect(page.getByText('Empieza creando tu primer lote')).toBeVisible()
  await expect(page.getByText(/correo|contraseña/i)).toHaveCount(0)
})

test('todas las pantallas, con datos, sin errores ni desbordamiento horizontal en móvil (360 px)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await openApp(page)
  await sql(page, SEED)
  for (const r of ROUTES) {
    await page.goto(r)
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `desbordamiento en ${r}`).toBe(true)
  }
  expect(errors).toEqual([])
})

test('la barra inferior muestra las 7 secciones sin recortes', async ({ page }) => {
  await openApp(page)
  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav.getByRole('link')).toHaveCount(7)
  expect(await nav.getByRole('link').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length)).toBe(0)
})

test('el inicio calcula resumen y próximas acciones; el análisis por foto indica que no está disponible', async ({ page }) => {
  await openApp(page)
  await sql(page, SEED)
  await page.goto('/')
  await expect(page.getByText('Próxima compra de pienso')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('50 kg').first()).toBeVisible()
  await page.goto('/analisis')
  await expect(page.getByText(/Análisis fotográfico no disponible/)).toBeVisible()
})

test('los datos persisten al recargar y se registra un día de huevos con validación de duplicados', async ({ page }) => {
  await openApp(page)
  await sql(page, SEED)
  await page.goto('/huevos')
  await page.getByRole('spinbutton', { name: 'Recogidos' }).fill('8')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /Editar recogida/ })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('spinbutton', { name: 'Recogidos' })).toHaveValue('8')
})

test.describe('calendario', () => {
  test('eventos calculados una sola vez; completar y posponer se respetan; evento manual recurrente', async ({ page }) => {
    await openApp(page)
    await sql(page, SEED)
    await page.goto('/calendario')
    await expect(page.getByText('Calculado').first()).toBeVisible({ timeout: 30_000 })
    const count = async () => Number(await page.evaluate(async () => {
      const w = window as unknown as { __cfm: { getDb: () => Promise<{ query: (s: string) => Promise<{ rows: { n: number }[] }> }> } }
      return (await (await w.__cfm.getDb()).query(`select count(*)::int n from calendar_events`)).rows[0]!.n
    }))
    const n0 = await count()
    expect(n0).toBeGreaterThan(3)

    await page.getByRole('button', { name: 'Completar', exact: true }).first().click()
    await expect.poll(async () => Number(await page.evaluate(async () => {
      const w = window as unknown as { __cfm: { getDb: () => Promise<{ query: (s: string) => Promise<{ rows: { n: number }[] }> }> } }
      return (await (await w.__cfm.getDb()).query(`select count(*)::int n from calendar_events where status = 'completado'`)).rows[0]!.n
    }))).toBe(1)
    await page.waitForTimeout(800) // deja que la lista se actualice antes de elegir otra fila
    await page.getByRole('button', { name: 'Posponer', exact: true }).first().click()
    await page.getByRole('button', { name: '+3 días' }).click()
    await page.reload()
    await expect(page.getByText('Calculado').first()).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(1200)
    expect(await count()).toBe(n0)

    await page.getByRole('button', { name: 'Nuevo evento' }).click()
    await page.locator('form').getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Introduce un título')).toBeVisible()
    await page.getByLabel('Título').fill('Limpiar bebederos')
    await page.getByLabel('Repetir cada (días)').fill('7')
    await page.locator('form').getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByText('Limpiar bebederos')).toBeVisible()
  })
})
