import { localDb } from './local/client'
import type { BeddingAddition, CalendarEvent, BeddingCondition, BeddingMaterial, CompostBatch, CompostMeasurement, CoopConfig, EggCollection, FeedAnalysisRow, FeedConsumption, FeedMovement, FeedPurchase, FeedSettings, FeedType, Flock, HenHistoryRow, Settings } from './types'
import type { EventForm, AdditionForm, AdjustmentForm, BatchForm, ConditionForm, CoopConfigForm, MaterialForm, MeasurementForm, NewLitterForm, ConsumptionForm, EggForm, FeedConfigForm, FeedSettingsForm, FeedTypeForm, FlockForm, HenChangeForm, PurchaseForm } from './schemas'
import { toISODate } from '@/lib/dates'
import type { SyncPlan } from '@/domain/calendar'

const db = () => localDb

// Un único usuario local: todas las filas son suyas.
async function userId(): Promise<string> {
  const { data } = await db().auth.getUser()
  return data.user.id
}

function check<T>(res: { data: T; error: { message: string; code?: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(translateError(res.error))
  return res.data as NonNullable<T>
}

function translateError(e: { message: string; code?: string }): string {
  if (e.code === '23505') return 'Ya existe un registro para esa fecha.'
  if (e.code === '23514') return 'Los datos no cumplen las restricciones (revisa los números introducidos).'
  if (e.code === '23503') return 'El registro está relacionado con otros datos.'
  return e.message
}

// ---------- ajustes ----------
export async function getSettings(): Promise<Settings> {
  const res = await db().from('settings').select('latitude, laying_rate_manual').maybeSingle()
  if (res.error) throw new Error(translateError(res.error))
  const row = res.data
  return row ? { latitude: Number(row.latitude), laying_rate_manual: row.laying_rate_manual } : { latitude: 40.4, laying_rate_manual: null }
}

export async function updateLatitude(latitude: number) {
  const uid = await userId()
  check(await db().from('settings').upsert({ user_id: uid, latitude }, { onConflict: 'user_id' }).select().single())
}

// ---------- lotes de gallinas ----------
export async function listFlocks(): Promise<Flock[]> {
  const rows = check(await db().from('chicken_groups').select('*').order('created_at'))
  const n = (v: unknown) => (v == null ? null : Number(v))
  return rows.map((r) => ({
    ...r, condition_factor: Number(r.condition_factor), laying_rate_manual: n(r.laying_rate_manual),
    feed_grams_per_hen: n(r.feed_grams_per_hen), feed_min_grams: n(r.feed_min_grams), feed_max_grams: n(r.feed_max_grams),
  })) as Flock[]
}

function flockPayload(f: FlockForm) {
  let birth = f.birth_date || null
  let estimated = false
  if (!birth && f.age_months != null) {
    const d = new Date()
    d.setDate(d.getDate() - Math.round(f.age_months * (365 / 12)))
    birth = toISODate(d)
    estimated = true
  }
  return {
    name: f.name,
    breed: f.breed,
    breed_profile: f.breed_profile,
    hen_count: f.hen_count,
    unproductive_count: f.unproductive_count,
    condition_factor: f.condition_factor,
    birth_date: birth,
    birth_date_estimated: estimated,
    laying_start_date: f.laying_start_date || null,
    farm_type: f.farm_type,
    status: f.status,
    laying_rate_manual: f.laying_rate_manual_pct == null ? null : f.laying_rate_manual_pct / 100,
    notes: f.notes || null,
  }
}

export async function createFlock(f: FlockForm): Promise<Flock> {
  const uid = await userId()
  const flock = check(await db().from('chicken_groups').insert({ user_id: uid, ...flockPayload(f) }).select().single())
  // El historial parte del número inicial, para poder reconstruir cuántas gallinas había en cada fecha.
  check(
    await db().from('chickens_history').insert({
      user_id: uid, group_id: flock.id, change_date: toISODate(), delta: f.hen_count,
      reason: 'incorporacion', count_after: f.hen_count, notes: 'Alta del lote',
    }).select().single(),
  )
  return flock as unknown as Flock
}

export async function updateFlock(id: string, f: FlockForm) {
  const { hen_count: _ignored, ...rest } = flockPayload(f)
  // El nº de gallinas solo cambia mediante altas/bajas, para mantener el historial coherente.
  check(await db().from('chicken_groups').update(rest).eq('id', id).select().single())
}

export async function deleteFlock(id: string) {
  check(await db().from('chicken_groups').delete().eq('id', id).select())
}

// ---------- historial de gallinas ----------
export async function listHenHistory(): Promise<HenHistoryRow[]> {
  return check(await db().from('chickens_history').select('*').order('change_date').order('created_at')) as HenHistoryRow[]
}

export async function changeHenCount(flock: Flock, f: HenChangeForm) {
  const uid = await userId()
  const delta = f.kind === 'incorporacion' ? f.amount : -f.amount
  const after = flock.hen_count + delta
  if (after < 0) throw new Error('No puede haber menos de 0 gallinas.')
  check(
    await db().from('chickens_history').insert({
      user_id: uid, group_id: flock.id, change_date: f.change_date, delta, reason: f.kind,
      count_after: after, notes: f.notes || null,
    }).select().single(),
  )
  // Si había improductivas de más tras una baja, se acotan para respetar la restricción.
  const unproductive = Math.min(flock.unproductive_count, after)
  check(await db().from('chicken_groups').update({ hen_count: after, unproductive_count: unproductive }).eq('id', flock.id).select().single())
}

// ---------- huevos ----------
export async function listEggs(): Promise<EggCollection[]> {
  return check(await db().from('egg_collections').select('*').order('collection_date', { ascending: false })) as EggCollection[]
}

export async function saveEgg(groupId: string, f: EggForm, existingId?: string) {
  const uid = await userId()
  const payload = { ...f, notes: f.notes || null }
  if (existingId) {
    check(await db().from('egg_collections').update(payload).eq('id', existingId).select().single())
  } else {
    check(await db().from('egg_collections').insert({ user_id: uid, group_id: groupId, ...payload }).select().single())
  }
}

export async function deleteEgg(id: string) {
  check(await db().from('egg_collections').delete().eq('id', id).select())
}


// ---------- alimentación ----------
const num = (v: unknown) => Number(v)

export async function listFeedTypes(): Promise<FeedType[]> {
  return check(await db().from('feed_types').select('*').order('name')) as FeedType[]
}

export async function createFeedType(f: FeedTypeForm) {
  const uid = await userId()
  check(await db().from('feed_types').insert({ user_id: uid, name: f.name, notes: f.notes || null }).select().single())
}

export async function deleteFeedType(id: string) {
  check(await db().from('feed_types').delete().eq('id', id).select())
}

export async function saveFeedConfig(groupId: string, f: FeedConfigForm) {
  check(await db().from('chicken_groups').update({
    bird_type: f.bird_type, feed_type_id: f.feed_type_id || null, feed_grams_per_hen: f.feed_grams_per_hen,
    feed_min_grams: f.feed_min_grams, feed_max_grams: f.feed_max_grams,
  }).eq('id', groupId).select().single())
}

export async function listPurchases(): Promise<FeedPurchase[]> {
  const rows = check(await db().from('feed_purchases').select('*').order('purchase_date', { ascending: false }))
  return rows.map((r) => ({ ...r, quantity_kg: num(r.quantity_kg), total_price: num(r.total_price), price_per_kg: num(r.price_per_kg) })) as FeedPurchase[]
}

export async function listMovements(): Promise<FeedMovement[]> {
  const rows = check(await db().from('feed_inventory_movements').select('*').order('movement_date', { ascending: false }).order('created_at', { ascending: false }))
  return rows.map((r) => ({ ...r, quantity_kg: num(r.quantity_kg) })) as FeedMovement[]
}

export async function listConsumption(): Promise<FeedConsumption[]> {
  const rows = check(await db().from('feed_consumption').select('*').order('consumption_date', { ascending: false }))
  return rows.map((r) => ({ ...r, grams_per_hen: num(r.grams_per_hen), total_kg: num(r.total_kg) })) as FeedConsumption[]
}

export async function recordPurchase(f: PurchaseForm) {
  check(await db().rpc('record_feed_purchase', {
    p_feed_type_id: f.feed_type_id, p_date: f.purchase_date, p_quantity_kg: f.quantity_kg, p_total_price: f.total_price,
    p_supplier: f.supplier || null, p_lot: f.lot || null, p_expiry: f.expiry_date || null, p_notes: f.notes || null,
  }))
}

export async function voidPurchase(id: string, reason: string) {
  check(await db().rpc('void_feed_purchase', { p_purchase_id: id, p_reason: reason || null }) as never)
}

export async function recordConsumption(f: ConsumptionForm, hens: number) {
  const totalKg = Math.round(((hens * f.grams_per_hen) / 1000) * 1000) / 1000
  check(await db().rpc('record_feed_consumption', {
    p_group_id: f.group_id, p_feed_type_id: f.feed_type_id, p_date: f.consumption_date,
    p_grams_per_hen: f.grams_per_hen, p_total_kg: totalKg, p_notes: f.notes || null,
  }))
}

export async function removeConsumption(id: string) {
  check(await db().rpc('delete_feed_consumption', { p_id: id }) as never)
}

export async function recordAdjustment(f: AdjustmentForm) {
  check(await db().rpc('record_feed_adjustment', {
    p_feed_type_id: f.feed_type_id, p_date: f.movement_date, p_kind: f.kind, p_quantity_kg: f.quantity_kg, p_notes: f.notes,
  }))
}

export async function getFeedSettings(): Promise<FeedSettings> {
  const res = await db().from('settings').select('feed_margin_days, feed_delivery_days, feed_cover_days').maybeSingle()
  if (res.error) throw new Error(translateError(res.error))
  return (res.data as unknown as FeedSettings | null) ?? { feed_margin_days: 7, feed_delivery_days: 2, feed_cover_days: 30 }
}

export async function saveFeedSettings(f: FeedSettingsForm) {
  const uid = await userId()
  check(await db().from('settings').upsert({ user_id: uid, ...f }, { onConflict: 'user_id' }).select().single())
}

// ---------- análisis nutricional ----------
export interface SaveAnalysisInput {
  productName: string
  stage: string
  feedTypeId: string | null
  extracted: unknown
  score: number | null
  category: string
  findings: unknown
  ingredients: { name: string; inclusion_pct: number | null; origin: string }[]
}

export async function saveAnalysis(a: SaveAnalysisInput) {
  check(await db().rpc('save_feed_analysis', {
    p_product_name: a.productName, p_stage: a.stage, p_feed_type_id: a.feedTypeId, p_source: 'manual',
    p_extracted: a.extracted, p_score: a.score, p_category: a.category, p_findings: a.findings, p_ingredients: a.ingredients,
  }))
}

export async function listAnalyses(): Promise<FeedAnalysisRow[]> {
  const rows = check(await db().from('feed_analyses').select('*').order('created_at', { ascending: false }))
  const ings = check(await db().from('feed_analysis_ingredients').select('id, analysis_id, name, inclusion_pct, origin, position'))
  return rows.map((r) => ({
    ...r, score: r.score == null ? null : Number(r.score),
    ingredients: ings.filter((i) => i.analysis_id === r.id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((i) => ({ id: i.id, name: i.name, inclusion_pct: i.inclusion_pct == null ? null : Number(i.inclusion_pct), origin: i.origin, position: i.position })),
  })) as FeedAnalysisRow[]
}

export async function deleteAnalysis(id: string) {
  check(await db().from('feed_analyses').delete().eq('id', id).select())
}

// ---------- cama y compost ----------
const nn = (v: unknown) => (v == null ? null : Number(v))

export async function listMaterials(): Promise<BeddingMaterial[]> {
  const rows = check(await db().from('bedding_materials').select('*').order('name'))
  return rows.map((r) => ({ ...r, dry_matter_pct: Number(r.dry_matter_pct), carbon_pct_dm: Number(r.carbon_pct_dm), nitrogen_pct_dm: Number(r.nitrogen_pct_dm), bulk_density_kg_m3: nn(r.bulk_density_kg_m3) })) as BeddingMaterial[]
}

export async function saveMaterial(f: MaterialForm, id?: string) {
  // Un valor editado por el usuario deja de ser la estimación inicial.
  const payload = { ...f, bulk_density_kg_m3: f.bulk_density_kg_m3 ?? null, source_note: f.source_note || null, is_estimate: false }
  if (id) check(await db().from('bedding_materials').update(payload).eq('id', id).select().single())
  else check(await db().from('bedding_materials').insert({ user_id: await userId(), ...payload, is_estimate: false }).select().single())
}

export async function deleteMaterial(id: string) {
  check(await db().from('bedding_materials').delete().eq('id', id).select())
}

export async function listCoopConfigs(): Promise<CoopConfig[]> {
  const rows = check(await db().from('coop_config').select('*'))
  return rows.map((r) => ({ ...r, area_m2: nn(r.area_m2), thickness_cm: nn(r.thickness_cm), cn_target: nn(r.cn_target) })) as CoopConfig[]
}

export async function saveCoopConfig(f: CoopConfigForm, existing: CoopConfig | undefined) {
  const uid = await userId()
  const payload = {
    area_m2: f.area_m2 ?? null, floor_type: f.floor_type, thickness_cm: f.thickness_cm ?? null, renewal_days: f.renewal_days,
    min_days_for_compost: f.min_days_for_compost, carbon_material_id: f.carbon_material_id || null,
    nitrogen_material_id: f.nitrogen_material_id || null, cn_target: f.cn_target ?? null,
  }
  if (existing) {
    check(await db().from('coop_config').update(payload).eq('id', existing.id).select().single())
    return
  }
  check(await db().from('coop_config').insert({ user_id: uid, group_id: f.group_id, litter_start_date: f.litter_start_date, ...payload }).select().single())
  if (f.initial_material_id && f.initial_kg) {
    check(await db().rpc('start_new_litter', {
      p_group_id: f.group_id, p_date: f.litter_start_date, p_material_id: f.initial_material_id, p_wet_kg: f.initial_kg, p_moisture_pct: f.initial_moisture_pct ?? null,
    }))
  }
}

export async function startNewLitter(groupId: string, f: NewLitterForm) {
  check(await db().rpc('start_new_litter', { p_group_id: groupId, p_date: f.date, p_material_id: f.material_id, p_wet_kg: f.wet_kg, p_moisture_pct: f.moisture_pct ?? null }))
}

export async function listAdditions(): Promise<BeddingAddition[]> {
  const rows = check(await db().from('bedding_additions').select('*').order('addition_date', { ascending: false }))
  return rows.map((r) => ({ ...r, quantity_kg: Number(r.quantity_kg), moisture_pct: nn(r.moisture_pct) })) as BeddingAddition[]
}

export async function addAddition(f: AdditionForm) {
  check(await db().from('bedding_additions').insert({
    user_id: await userId(), group_id: f.group_id, material_id: f.material_id, addition_date: f.addition_date,
    quantity_kg: f.quantity_kg, moisture_pct: f.moisture_pct ?? null, notes: f.notes || null,
  }).select().single())
}

export async function deleteAddition(id: string) {
  check(await db().from('bedding_additions').delete().eq('id', id).select())
}

export async function listConditions(): Promise<BeddingCondition[]> {
  const rows = check(await db().from('bedding_conditions').select('*').order('measured_on', { ascending: false }))
  return rows.map((r) => ({ ...r, moisture_pct: nn(r.moisture_pct), temperature_c: nn(r.temperature_c) })) as BeddingCondition[]
}

export async function saveCondition(f: ConditionForm) {
  const e = <T extends string>(v: '' | T) => (v === '' ? null : v)
  check(await db().from('bedding_conditions').upsert({
    user_id: await userId(), group_id: f.group_id, measured_on: f.measured_on, moisture_pct: f.moisture_pct ?? null,
    temperature_c: f.temperature_c ?? null, odor: e(f.odor), compaction: e(f.compaction),
    wet_zones: f.wet_zones === '' ? null : f.wet_zones === 'si', decomposition: e(f.decomposition), hygiene: e(f.hygiene), notes: f.notes || null,
  }, { onConflict: 'group_id,measured_on' }).select().single())
}

export async function deleteCondition(id: string) {
  check(await db().from('bedding_conditions').delete().eq('id', id).select())
}

export async function listBatches(): Promise<CompostBatch[]> {
  return check(await db().from('compost_batches').select('*').order('created_at', { ascending: false })) as CompostBatch[]
}

export async function createBatch(f: BatchForm) {
  check(await db().from('compost_batches').insert({ user_id: await userId(), name: f.name, started_on: f.started_on || null, source_notes: f.source_notes || null, status: f.started_on ? 'activo' : 'planificado' }).select().single())
}

export async function setBatchStatus(id: string, status: CompostBatch['status']) {
  check(await db().from('compost_batches').update({ status }).eq('id', id).select().single())
}

export async function listMeasurements(): Promise<CompostMeasurement[]> {
  const rows = check(await db().from('compost_measurements').select('*').order('measured_on', { ascending: false }))
  return rows.map((r) => ({ ...r, temperature_c: nn(r.temperature_c), moisture_pct: nn(r.moisture_pct) })) as CompostMeasurement[]
}

export async function addMeasurement(f: MeasurementForm) {
  check(await db().from('compost_measurements').insert({
    user_id: await userId(), batch_id: f.batch_id, measured_on: f.measured_on, temperature_c: f.temperature_c ?? null,
    moisture_pct: f.moisture_pct ?? null, turned: f.turned, notes: f.notes || null,
  }).select().single())
}

export async function getCnRange(): Promise<{ min: number; max: number }> {
  const res = await db().from('settings').select('cn_target_min, cn_target_max').maybeSingle()
  if (res.error) throw new Error(translateError(res.error))
  return res.data ? { min: Number(res.data.cn_target_min), max: Number(res.data.cn_target_max) } : { min: 25, max: 30 }
}

export async function saveCnRange(min: number, max: number) {
  const uid = await userId()
  check(await db().from('settings').upsert({ user_id: uid, cn_target_min: min, cn_target_max: max }, { onConflict: 'user_id' }).select().single())
}

// ---------- calendario ----------
export async function listEvents(): Promise<CalendarEvent[]> {
  return check(await db().from('calendar_events').select('*').order('event_date', { ascending: true })) as CalendarEvent[]
}

export async function createEvent(f: EventForm) {
  check(await db().from('calendar_events').insert({
    user_id: await userId(), title: f.title, category: f.category, event_date: f.event_date, description: f.description || null,
    is_alert: f.is_alert, recurrence_days: f.recurrence_days, origin: 'manual', status: 'pendiente',
  }).select().single())
}

/** Solo eventos manuales: los calculados se regeneran desde los datos. */
export async function updateEvent(id: string, f: EventForm) {
  check(await db().from('calendar_events').update({
    title: f.title, category: f.category, event_date: f.event_date, description: f.description || null,
    is_alert: f.is_alert, recurrence_days: f.recurrence_days,
  }).eq('id', id).eq('origin', 'manual').select().single())
}

export async function deleteEvent(id: string) {
  check(await db().from('calendar_events').delete().eq('id', id).eq('origin', 'manual').select().single())
}

export async function completeEvent(id: string) { check(await db().rpc('complete_calendar_event', { p_id: id })) }
export async function reopenEvent(id: string) { check(await db().rpc('reopen_calendar_event', { p_id: id })) }
export async function postponeEvent(id: string, newDate: string) { check(await db().rpc('postpone_calendar_event', { p_id: id, p_new_date: newDate })) }

/** Aplica el plan de sincronización de eventos calculados. Solo toca eventos calculados y pendientes. */
export async function applySyncPlan(plan: SyncPlan) {
  const uid = await userId()
  if (plan.insert.length) {
    // ignoreDuplicates: si otra pestaña insertó la misma clave a la vez, no falla ni duplica.
    check(await db().from('calendar_events').upsert(
      plan.insert.map((e) => ({
        user_id: uid, title: e.title, description: e.description, category: e.category, event_date: e.date, is_alert: e.isAlert,
        origin: 'calculado', status: 'pendiente', source_key: e.sourceKey,
      })),
      { onConflict: 'user_id,source_key', ignoreDuplicates: true },
    ).select())
  }
  for (const u of plan.update) {
    const p = u.patch
    const patch: Record<string, unknown> = {}
    if (p.title !== undefined) patch.title = p.title
    if (p.description !== undefined) patch.description = p.description
    if (p.category !== undefined) patch.category = p.category
    if (p.date !== undefined) patch.event_date = p.date
    if (p.isAlert !== undefined) patch.is_alert = p.isAlert
    check(await db().from('calendar_events').update(patch).eq('id', u.id).eq('origin', 'calculado').eq('status', 'pendiente').select())
  }
  if (plan.remove.length) {
    check(await db().from('calendar_events').delete().in('id', plan.remove).eq('origin', 'calculado').eq('status', 'pendiente').select())
  }
}

export async function getAlertDays(): Promise<number> {
  const res = await db().from('settings').select('alert_days_before').maybeSingle()
  if (res.error) throw new Error(translateError(res.error))
  const n = res.data ? Number(res.data.alert_days_before) : NaN
  return Number.isInteger(n) && n >= 0 ? n : 5
}

export async function saveAlertDays(days: number) {
  const uid = await userId()
  check(await db().from('settings').upsert({ user_id: uid, alert_days_before: days }, { onConflict: 'user_id' }).select().single())
}
