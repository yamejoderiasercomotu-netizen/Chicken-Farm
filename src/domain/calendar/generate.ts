import { addDays } from '@/lib/dates'
import type { StrawPrediction } from '@/domain/compost'

export type EventCategory = 'alimentacion' | 'cama_compost' | 'produccion' | 'mantenimiento'

export interface DesiredEvent {
  /** Identifica el evento calculado. Incluye el «ciclo» (última compra, última aportación…) para que, al empezar un ciclo nuevo, se genere uno nuevo. */
  sourceKey: string
  title: string
  description: string
  category: EventCategory
  date: string
  isAlert: boolean
}

export interface CalendarInputs {
  today: string
  feed: {
    typeId: string; typeName: string; dailyKg: number; stockKg: number; marginDays: number
    forecast: { days: number; depletionDate: string; buyDate: string; buyOverdue: boolean } | null
    recommendedKg: number | null
    lastPurchaseDate: string | null
    lots: { id: string; expiryDate: string | null; remainingKg: number }[]
  }[]
  litter: {
    groupId: string; groupName: string; start: string; lastAdditionDate: string; reviewDate: string; minDays: number
    prediction: StrawPrediction; strawName: string | null; lastConditionDate: string | null
    readiness: 'listo' | 'casi' | 'no_listo' | 'datos_insuficientes'
  }[]
  compost: { batchId: string; name: string; status: 'planificado' | 'activo' | 'maduracion' | 'terminado'; startedOn: string | null; lastMeasurementDate: string | null; lastTemperatureC: number | null; lastTurnDate: string | null }[]
  production: { hasFlocks: boolean; eggsRecordedToday: boolean; underperforming: { groupId: string; groupName: string; weekKey: string; realRate: number; expectedRate: number }[] }
}

/** ESTIMACIÓN (configurable en el futuro): intervalos habituales entre controles. */
export const INTERVALS = {
  conditionsDays: 14,
  compostActiveTurnDays: 7,
  compostMaturingTurnDays: 14,
  strawPurchaseLeadDays: 3,
  expiryAlertDays: 30,
  underperformanceThreshold: 0.15,
}

const kgText = (n: number) => `${Math.round(n)} kg`
const esDate = (iso: string) => iso.split('-').reverse().join('/')

export function generateEvents(i: CalendarInputs): DesiredEvent[] {
  const out: DesiredEvent[] = []
  const t = i.today

  // ---------- ALIMENTACIÓN ----------
  for (const f of i.feed) {
    const cycle = f.lastPurchaseDate ?? 'sin-compras'
    if (f.dailyKg > 0 && f.forecast) {
      const urgent = f.forecast.days <= f.marginDays
      out.push({
        sourceKey: `feed:depletion:${f.typeId}:${cycle}`, category: 'alimentacion', date: f.forecast.depletionDate, isAlert: urgent,
        title: `Se agota el pienso «${f.typeName}»`,
        description: `Estimación con ${f.stockKg.toFixed(1).replace('.', ',')} kg y ${f.dailyKg.toFixed(2).replace('.', ',')} kg/día.`,
      })
      out.push({
        sourceKey: `feed:buy:${f.typeId}:${cycle}`, category: 'alimentacion', date: f.forecast.buyDate, isAlert: f.forecast.buyOverdue,
        title: `Comprar pienso «${f.typeName}»`,
        description: f.recommendedKg != null && f.recommendedKg > 0 ? `Cantidad recomendada ≈ ${kgText(f.recommendedKg)}.` : 'Reposición recomendada para mantener el margen de seguridad.',
      })
    }
    for (const lot of f.lots) {
      if (!lot.expiryDate || lot.remainingKg <= 0.005) continue
      const alert = lot.expiryDate <= addDays(t, INTERVALS.expiryAlertDays)
      out.push({
        sourceKey: `feed:expiry:${lot.id}`, category: 'alimentacion', date: lot.expiryDate, isAlert: alert,
        title: `Caduca un lote de «${f.typeName}»`,
        description: `Quedan ≈ ${lot.remainingKg.toFixed(1).replace('.', ',')} kg de ese lote (reparto por antigüedad, aproximado).`,
      })
    }
  }

  // ---------- CAMA Y COMPOST ----------
  for (const l of i.litter) {
    const cycle = l.lastAdditionDate
    const p = l.prediction
    if (p.kind === 'ahora' || p.kind === 'futuro') {
      const date = p.kind === 'ahora' ? t : p.date
      const kg = p.wetKg != null ? ` ≈ ${kgText(p.wetKg)}` : ''
      out.push({
        sourceKey: `litter:straw:${l.groupId}:${cycle}`, category: 'cama_compost', date, isAlert: p.kind === 'ahora',
        title: `Añadir ${l.strawName?.toLowerCase() ?? 'material carbonoso'} a la cama de «${l.groupName}»${kg}`,
        description: p.note,
      })
      const buyDate = p.kind === 'ahora' ? t : (addDays(date, -INTERVALS.strawPurchaseLeadDays) < t ? t : addDays(date, -INTERVALS.strawPurchaseLeadDays))
      out.push({
        sourceKey: `litter:strawbuy:${l.groupId}:${cycle}`, category: 'cama_compost', date: buyDate, isAlert: false,
        title: `Comprar ${l.strawName?.toLowerCase() ?? 'material carbonoso'} para «${l.groupName}»${kg}`,
        description: 'Con antelación a la próxima incorporación prevista.',
      })
    }
    out.push({
      sourceKey: `litter:review:${l.groupId}:${cycle}`, category: 'cama_compost', date: l.reviewDate, isAlert: false,
      title: `Revisar o renovar la cama de «${l.groupName}»`, description: 'Según la frecuencia configurada.',
    })
    const condBase = l.lastConditionDate ?? l.start
    out.push({
      sourceKey: `litter:conditions:${l.groupId}:${condBase}`, category: 'cama_compost',
      date: l.lastConditionDate ? addDays(l.lastConditionDate, INTERVALS.conditionsDays) < t ? t : addDays(l.lastConditionDate, INTERVALS.conditionsDays) : t,
      isAlert: false, title: `Revisar humedad y temperatura de la cama de «${l.groupName}»`,
      description: 'Registra la medición en Cama y compost: alimenta la valoración de si está lista para compostar.',
    })
    const readyDate = addDays(l.start, l.minDays)
    out.push({
      sourceKey: `litter:ready:${l.groupId}:${l.start}`, category: 'cama_compost',
      date: l.readiness === 'listo' ? t : readyDate < t ? t : readyDate, isAlert: l.readiness === 'listo',
      title: l.readiness === 'listo' ? `Cama de «${l.groupName}» lista: valorar retirarla e iniciar el compostaje` : `Valorar la retirada de la cama de «${l.groupName}» e inicio del compostaje`,
      description: `Se alcanza el tiempo mínimo orientativo (${l.minDays} días). Decide mirando humedad, olor, estructura e higiene, no solo la relación C/N.`,
    })
  }

  for (const b of i.compost) {
    if (b.status !== 'activo' && b.status !== 'maduracion') continue
    const base = b.lastTurnDate ?? b.startedOn ?? t
    const every = b.status === 'activo' ? INTERVALS.compostActiveTurnDays : INTERVALS.compostMaturingTurnDays
    const hot = b.lastTemperatureC != null && b.lastTemperatureC > 65
    const due = addDays(base, every)
    out.push({
      sourceKey: `compost:turn:${b.batchId}:${b.lastMeasurementDate ?? b.startedOn ?? 'inicio'}`, category: 'cama_compost',
      date: hot ? t : due < t ? t : due, isAlert: hot,
      title: `Voltear y controlar el compost «${b.name}»`,
      description: hot ? `Última temperatura ${b.lastTemperatureC} °C (> 65 °C): voltear para enfriar y airear.` : 'Mide temperatura y humedad y voltea si hace falta.',
    })
  }

  // ---------- PRODUCCIÓN ----------
  if (i.production.hasFlocks && !i.production.eggsRecordedToday) {
    out.push({ sourceKey: `prod:eggs:${t}`, category: 'produccion', date: t, isAlert: false, title: 'Registrar la recogida de huevos de hoy', description: 'Un día sin registro no cuenta como cero huevos.' })
  }
  for (const u of i.production.underperforming) {
    out.push({
      sourceKey: `prod:under:${u.groupId}:${u.weekKey}`, category: 'produccion', date: t, isAlert: true,
      title: `Producción de «${u.groupName}» por debajo de lo previsto`,
      description: `Puesta real ${(u.realRate * 100).toFixed(0)} % frente a ${(u.expectedRate * 100).toFixed(0)} % estimado (últimas 2 semanas). Revisa alimentación, agua, luz, estrés y salud.`,
    })
  }
  return out
}

/** ¿La puesta real es claramente inferior a la prevista? Necesita suficientes días con registro. */
export function isUnderperforming(p: { recordedDays: number; collected: number; expected: number | null }, threshold = INTERVALS.underperformanceThreshold): boolean {
  if (p.recordedDays < 5 || p.expected == null || p.expected <= 0) return false
  return p.collected < p.expected * (1 - threshold)
}

export function mondayOf(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

// ---------- sincronización ----------
export interface ExistingEvent {
  id: string; sourceKey: string | null; origin: 'manual' | 'calculado'; status: 'pendiente' | 'completado' | 'pospuesto'
  title: string; description: string | null; category: EventCategory; eventDate: string; isAlert: boolean
}

export interface SyncPlan {
  insert: DesiredEvent[]
  update: { id: string; patch: Partial<Pick<DesiredEvent, 'title' | 'description' | 'category' | 'date' | 'isAlert'>> }[]
  remove: string[]
}

/**
 * Compara lo calculado con lo guardado:
 *  - nuevo → se inserta; pendiente con cambios → se actualiza (el calendario se mueve solo al cambiar los datos);
 *  - completado o pospuesto → no se toca (es decisión del usuario);
 *  - pendiente cuya predicción ya no existe → se retira.
 */
export function planSync(existing: ExistingEvent[], desired: DesiredEvent[]): SyncPlan {
  const calc = new Map(existing.filter((e) => e.origin === 'calculado' && e.sourceKey).map((e) => [e.sourceKey as string, e]))
  const want = new Map<string, DesiredEvent>()
  for (const d of desired) want.set(d.sourceKey, d) // la última gana si hay claves repetidas
  const plan: SyncPlan = { insert: [], update: [], remove: [] }
  for (const d of want.values()) {
    const cur = calc.get(d.sourceKey)
    if (!cur) { plan.insert.push(d); continue }
    if (cur.status !== 'pendiente') continue
    const patch: SyncPlan['update'][number]['patch'] = {}
    if (cur.eventDate !== d.date) patch.date = d.date
    if (cur.title !== d.title) patch.title = d.title
    if ((cur.description ?? '') !== d.description) patch.description = d.description
    if (cur.category !== d.category) patch.category = d.category
    if (cur.isAlert !== d.isAlert) patch.isAlert = d.isAlert
    if (Object.keys(patch).length > 0) plan.update.push({ id: cur.id, patch })
  }
  for (const [key, cur] of calc) if (!want.has(key) && cur.status === 'pendiente') plan.remove.push(cur.id)
  return plan
}

export const isPlanEmpty = (p: SyncPlan) => p.insert.length + p.update.length + p.remove.length === 0
export { esDate }
