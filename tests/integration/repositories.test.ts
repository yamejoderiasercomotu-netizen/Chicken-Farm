import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDb, useDatabase, validateBackup, LOCAL_USER_ID } from '@/data/local/pg'
import * as repo from '@/data/repositories'
import { addDays, toISODate } from '@/lib/dates'

/**
 * Integración REAL: los repositorios de la app contra Postgres (PGlite) con las migraciones reales.
 * Es la misma base que corre en el navegador.
 */
let db: PGlite
const today = toISODate()

beforeAll(async () => { db = await createDb(); useDatabase(db) })
afterAll(async () => { useDatabase(null); await db.close() })

const flockForm = { name: 'Gallinero', breed: 'ISA Brown', breed_profile: 'hibrida_comercial' as const, hen_count: 10, unproductive_count: 0, condition_factor: 1, birth_date: addDays(today, -300), age_months: undefined, laying_start_date: '', farm_type: 'campera' as const, status: 'produccion' as const, laying_rate_manual_pct: undefined, notes: '' }

describe('arranque', () => {
  it('crea el usuario local con ajustes y materiales de referencia marcados como estimación', async () => {
    expect(await repo.getAlertDays()).toBe(5)
    const mats = await repo.listMaterials()
    expect(mats.length).toBeGreaterThanOrEqual(5)
    expect(mats.every((m) => m.is_estimate)).toBe(true)
    const rls = (await db.query(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).rows[0] as { n: number }
    expect(rls.n).toBe(0)
  })
  it('las migraciones no se aplican dos veces', async () => {
    const n = (await db.query<{ n: number }>(`select count(*)::int n from app_meta.migrations`)).rows[0]!.n
    expect(n).toBe(7)
  })
})

describe('lotes y huevos', () => {
  let flockId = ''
  it('crea un lote con su historial inicial y tipos numéricos correctos', async () => {
    const f = await repo.createFlock(flockForm)
    flockId = f.id
    const [row] = await repo.listFlocks()
    expect(row).toMatchObject({ name: 'Gallinero', hen_count: 10 })
    expect(typeof row!.condition_factor).toBe('number')
    const h = await repo.listHenHistory()
    expect(h).toHaveLength(1)
    expect(h[0]!.count_after).toBe(10)
  })
  it('altas y bajas mantienen historial y cuentas; no permite bajar de 0', async () => {
    const [f] = await repo.listFlocks()
    await repo.changeHenCount(f!, { kind: 'baja', amount: 3, change_date: today, notes: '' } as never)
    expect((await repo.listFlocks())[0]!.hen_count).toBe(7)
    await expect(repo.changeHenCount((await repo.listFlocks())[0]!, { kind: 'baja', amount: 99, change_date: today, notes: '' } as never)).rejects.toThrow()
  })
  it('un día = un registro; las fechas son texto ISO', async () => {
    const form = { collection_date: today, collected: 6, broken: 1, defective: 0, for_consumption: 2, for_sale: 0, notes: '' }
    await repo.saveEgg(flockId, form)
    await expect(repo.saveEgg(flockId, form)).rejects.toThrow(/Ya existe/)
    const eggs = await repo.listEggs()
    expect(eggs).toHaveLength(1)
    expect(eggs[0]!.collection_date).toBe(today)
    await repo.saveEgg(flockId, { ...form, collected: 8 }, eggs[0]!.id)
    expect((await repo.listEggs())[0]!.collected).toBe(8)
  })
  it('rechaza datos incoherentes (rotos + defectuosos > recogidos)', async () => {
    await expect(repo.saveEgg(flockId, { collection_date: addDays(today, -1), collected: 2, broken: 2, defective: 1, for_consumption: 0, for_sale: 0, notes: '' })).rejects.toThrow()
  })
})

describe('pienso: libro de movimientos', () => {
  it('compra, consumo, ajuste y anulación cuadran; el libro es inmutable', async () => {
    await repo.createFeedType({ name: 'Puesta', notes: '' } as never)
    const [ft] = await repo.listFeedTypes()
    await repo.recordPurchase({ feed_type_id: ft!.id, purchase_date: addDays(today, -5), quantity_kg: 50, total_price: 40, supplier: '', lot: 'L1', expiry_date: '', notes: '' } as never)
    const stock = async () => (await repo.listMovements()).reduce((s, m) => s + m.quantity_kg, 0)
    expect(await stock()).toBe(50)
    await repo.recordAdjustment({ feed_type_id: ft!.id, movement_date: today, kind: 'perdida', quantity_kg: 2, notes: 'humedad' } as never)
    expect(await stock()).toBe(48)
    const [p] = await repo.listPurchases()
    expect(p!.price_per_kg).toBeCloseTo(0.8, 4)
    await expect(db.query(`delete from feed_inventory_movements`)).rejects.toThrow()
    await expect(db.query(`update feed_inventory_movements set quantity_kg = 1`)).rejects.toThrow()
    await repo.voidPurchase(p!.id, 'error de tecleo')
    expect(await stock()).toBe(-2 + 0) // la compra se contraasienta; queda solo la pérdida
  })
})

describe('consumo, análisis y cama', () => {
  it('consumo: se descuenta del stock, se corrige con contraasiento y no permite duplicar el día', async () => {
    const [flock] = await repo.listFlocks(); const [ft] = await repo.listFeedTypes()
    const stock = async () => (await repo.listMovements()).reduce((s, m) => s + m.quantity_kg, 0)
    const before = await stock()
    await repo.recordConsumption({ group_id: flock!.id, feed_type_id: ft!.id, consumption_date: today, grams_per_hen: 100, notes: '' }, 7)
    expect(await stock()).toBeCloseTo(before - 0.7, 6)
    // volver a registrar el mismo día corrige (no duplica)
    await repo.recordConsumption({ group_id: flock!.id, feed_type_id: ft!.id, consumption_date: today, grams_per_hen: 120, notes: '' }, 7)
    expect(await stock()).toBeCloseTo(before - 0.84, 6)
    expect((await repo.listConsumption()).filter((c) => c.consumption_date === today)).toHaveLength(1)
    await repo.removeConsumption((await repo.listConsumption())[0]!.id)
    expect(await stock()).toBeCloseTo(before, 6)
  })
  it('análisis: se guarda con sus ingredientes ordenados y se lista con ellos', async () => {
    await repo.saveAnalysis({
      productName: 'Puesta 17', stage: 'puesta', feedTypeId: null, extracted: { protein: { value: 17.5, origin: 'declarado' } }, score: 91.2, category: 'optimo',
      findings: {}, ingredients: [{ name: 'Maíz', inclusion_pct: 40, origin: 'declarado' }, { name: 'Soja', inclusion_pct: 20, origin: 'declarado' }],
    } as never)
    const [a] = await repo.listAnalyses()
    expect(a).toMatchObject({ product_name: 'Puesta 17', score: 91.2 })
    expect(a!.ingredients.map((i) => i.name)).toEqual(['Maíz', 'Soja'])
    expect(a!.ingredients[0]!.inclusion_pct).toBe(40)
  })
  it('cama: configurar el gallinero, reiniciar la cama y registrar aportaciones', async () => {
    const [flock] = await repo.listFlocks(); const mats = await repo.listMaterials()
    const straw = mats.find((m) => m.kind === 'paja')!
    await expect(repo.startNewLitter(flock!.id, { date: today, material_id: straw.id, wet_kg: 20, moisture_pct: 12 })).rejects.toThrow(/Configura primero/)
    await repo.saveCoopConfig({ group_id: flock!.id, area_m2: 8, floor_type: 'tierra', thickness_cm: 10, renewal_days: 30, min_days_for_compost: 60, carbon_material_id: straw.id, nitrogen_material_id: '', cn_target: undefined, litter_start_date: addDays(today, -10), initial_material_id: '', initial_wet_kg: undefined } as never, undefined)
    const [cfg] = await repo.listCoopConfigs()
    expect(cfg).toMatchObject({ renewal_days: 30, area_m2: 8 })
    await repo.startNewLitter(flock!.id, { date: today, material_id: straw.id, wet_kg: 20, moisture_pct: 12 })
    expect((await repo.listAdditions()).some((a) => a.quantity_kg === 20 && a.addition_date === today)).toBe(true)
    expect((await repo.listCoopConfigs())[0]!.litter_start_date).toBe(today)
  })
})

describe('calendario', () => {
  it('completar un evento manual recurrente crea el siguiente desde hoy', async () => {
    await repo.createEvent({ title: 'Limpiar bebederos', category: 'mantenimiento', event_date: addDays(today, -3), description: '', is_alert: false, recurrence_days: 7 })
    const [ev] = await repo.listEvents()
    await repo.completeEvent(ev!.id)
    const all = await repo.listEvents()
    expect(all).toHaveLength(2)
    expect(all.find((e) => e.status === 'pendiente')!.event_date).toBe(addDays(today, 7))
    await expect(repo.completeEvent(ev!.id)).rejects.toThrow(/ya está completado/)
  })
  it('posponer conserva la fecha original solo la primera vez', async () => {
    const pending = (await repo.listEvents()).find((e) => e.status === 'pendiente')!
    await repo.postponeEvent(pending.id, addDays(today, 9))
    await repo.postponeEvent(pending.id, addDays(today, 12))
    const e = (await repo.listEvents()).find((x) => x.id === pending.id)!
    expect(e).toMatchObject({ status: 'pospuesto', event_date: addDays(today, 12), postponed_from: addDays(today, 7) })
  })
  it('la sincronización de eventos calculados es idempotente (misma clave no duplica)', async () => {
    const ev = { sourceKey: 'feed:buy:x:y', title: 'Comprar', description: 'd', category: 'alimentacion' as const, date: today, isAlert: false }
    await repo.applySyncPlan({ insert: [ev], update: [], remove: [] })
    await repo.applySyncPlan({ insert: [ev], update: [], remove: [] })
    expect((await repo.listEvents()).filter((e) => e.source_key === 'feed:buy:x:y')).toHaveLength(1)
  })
})

describe('copia de seguridad', () => {
  it('exporta y se puede validar y restaurar en otra base con los mismos datos', async () => {
    const blob = (await db.dumpDataDir('gzip')) as Blob
    expect(blob.size).toBeGreaterThan(1000)
    const info = await validateBackup(blob)
    expect(info.migrations).toBe(7)
    const copy = await PGlite.create({ loadDataDir: blob })
    expect((await copy.query<{ n: number }>(`select count(*)::int n from chicken_groups`)).rows[0]!.n).toBe(1)
    expect((await copy.query<{ n: number }>(`select count(*)::int n from auth.users where id = '${LOCAL_USER_ID}'`)).rows[0]!.n).toBe(1)
    await copy.close()
    await expect(validateBackup(new Blob(['no es una copia']))).rejects.toThrow()
  })
})
