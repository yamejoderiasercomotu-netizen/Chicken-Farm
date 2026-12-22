import { addDays } from '@/lib/dates'
import {
  carbonMaterialNeeded, cnRatio, nitrogenMaterialNeeded, portionBalance, sumBalances,
  type CnStatus, type Material, type MixBalance, type Needed,
} from './balance'
import { cnStatus } from './balance'
import type { ManureEstimate, Triple } from './manure'

export interface Addition { date: string; wetKg: number; material: Material }

export interface LitterState {
  /** Aportes de material de cama (determinista, a partir de los registros). */
  additions: MixBalance
  /** Estado total = cama + deyecciones estimadas (intervalo). */
  carbonKg: Triple
  nitrogenKg: Triple
  cn: Triple | null
  status: CnStatus
  /** El estado solo se afirma si todo el intervalo cae en el mismo lado; si no, se avisa de la ambigüedad. */
  statusAmbiguous: boolean
}

export function litterState(additions: Addition[], manure: ManureEstimate | null, range: { min: number; max: number }): LitterState {
  const add = sumBalances(additions.map((a) => portionBalance({ wetKg: a.wetKg, material: a.material })))
  const m = manure
  const carbonKg: Triple = { min: add.carbonKg + (m?.carbonKg.min ?? 0), central: add.carbonKg + (m?.carbonKg.central ?? 0), max: add.carbonKg + (m?.carbonKg.max ?? 0) }
  const nitrogenKg: Triple = { min: add.nitrogenKg + (m?.nitrogenKg.min ?? 0), central: add.nitrogenKg + (m?.nitrogenKg.central ?? 0), max: add.nitrogenKg + (m?.nitrogenKg.max ?? 0) }
  const ok = nitrogenKg.min > 0 && (additions.length > 0 || m != null)
  const cn: Triple | null = ok
    ? { min: carbonKg.min / nitrogenKg.max, central: carbonKg.central / nitrogenKg.central, max: carbonKg.max / nitrogenKg.min }
    : null
  const status = cnStatus(cn?.central ?? null, range)
  const statusAmbiguous = cn != null && cnStatus(cn.min, range) !== cnStatus(cn.max, range)
  return { additions: add, carbonKg, nitrogenKg, cn, status, statusAmbiguous }
}

/** Cantidad de material necesaria para llegar al objetivo según el estado central. */
export function recommendation(state: LitterState, target: number, carbonMat: Material | null, nitrogenMat: Material | null): { kind: 'anadir_carbono' | 'anadir_nitrogeno' | 'ninguna'; needed: Needed | null } {
  if (!state.cn) return { kind: 'ninguna', needed: null }
  const s = { carbonKg: state.carbonKg.central, nitrogenKg: state.nitrogenKg.central }
  if (state.cn.central < target && carbonMat) return { kind: 'anadir_carbono', needed: carbonMaterialNeeded(s, target, carbonMat) }
  if (state.cn.central > target && nitrogenMat) return { kind: 'anadir_nitrogeno', needed: nitrogenMaterialNeeded(s, target, nitrogenMat) }
  return { kind: 'ninguna', needed: null }
}

export interface DailyFlow { date: string; manureDmKg: number; manureCarbonKg: number; manureNitrogenKg: number }

export interface TimelinePoint {
  date: string
  carbonKg: number; nitrogenKg: number; cn: number | null
  strawCarbonKg: number; strawNitrogenKg: number
  manureDmKg: number; additionsDmKg: number
}

/** Evolución acumulada día a día (valores centrales) desde el inicio de la cama. */
export function litterTimeline(additions: Addition[], flows: DailyFlow[], from: string, to: string): TimelinePoint[] {
  const byDate = new Map<string, DailyFlow>(flows.map((f) => [f.date, f]))
  const addByDate = new Map<string, Addition[]>()
  for (const a of additions) addByDate.set(a.date, [...(addByDate.get(a.date) ?? []), a])
  const out: TimelinePoint[] = []
  let sc = 0, sn = 0, mc = 0, mn = 0, mdm = 0, adm = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const a of addByDate.get(d) ?? []) {
      const b = portionBalance({ wetKg: a.wetKg, material: a.material })
      sc += b.carbonKg; sn += b.nitrogenKg; adm += b.dmKg
    }
    const f = byDate.get(d)
    if (f) { mc += f.manureCarbonKg; mn += f.manureNitrogenKg; mdm += f.manureDmKg }
    out.push({ date: d, carbonKg: sc + mc, nitrogenKg: sn + mn, cn: cnRatio(sc + mc, sn + mn), strawCarbonKg: sc, strawNitrogenKg: sn, manureDmKg: mdm, additionsDmKg: adm })
  }
  return out
}

export type StrawPrediction =
  | { kind: 'ahora'; wetKg: number | null; note: string }
  | { kind: 'futuro'; daysUntil: number; date: string; wetKg: number | null; note: string }
  | { kind: 'no_necesaria'; note: string }
  | { kind: 'sin_datos'; note: string }

/**
 * Cuándo y cuánta paja añadir. Las deyecciones aportan cada día (Δc, Δn) con C/N propio bajo, por lo que la relación
 * de la cama baja con el tiempo. El umbral es el mínimo del rango (p. ej. 25). Se resuelve (C + Δc·t)/(N + Δn·t) = Tmin.
 */
export function predictStrawAddition(p: {
  state: { carbonKg: number; nitrogenKg: number }
  dailyManure: { carbonKg: number; nitrogenKg: number }
  range: { min: number; max: number }
  target: number
  straw: Material | null
  today: string
  horizonDays?: number
}): StrawPrediction {
  const { state, dailyManure: d, range, target, straw, today } = p
  if (state.nitrogenKg <= 0 && state.carbonKg <= 0) return { kind: 'sin_datos', note: 'Aún no hay aportes de cama registrados.' }
  if (!straw) return { kind: 'sin_datos', note: 'Elige un material carbonoso (paja) para calcular cuánto añadir.' }
  const kg = (c: number, n: number) => { const r = carbonMaterialNeeded({ carbonKg: c, nitrogenKg: n }, target, straw); return r.ok ? r.wetKg : null }
  const cn = cnRatio(state.carbonKg, state.nitrogenKg)
  if (cn != null && cn < range.min) return { kind: 'ahora', wetKg: kg(state.carbonKg, state.nitrogenKg), note: `La relación C/N estimada (${cn.toFixed(1)}) está por debajo del mínimo ${range.min}.` }
  const slope = d.carbonKg - range.min * d.nitrogenKg // >0 → la cama nunca baja del umbral con este flujo
  if (d.nitrogenKg <= 0 || slope >= 0) return { kind: 'no_necesaria', note: 'Con el aporte diario de deyecciones estimado, la relación no bajará del mínimo.' }
  const t = (state.carbonKg - range.min * state.nitrogenKg) / -slope
  const horizon = p.horizonDays ?? 365
  if (t > horizon) return { kind: 'no_necesaria', note: `No se prevé bajar del mínimo en los próximos ${horizon} días.` }
  const days = Math.max(0, Math.ceil(t))
  return {
    kind: 'futuro', daysUntil: days, date: addDays(today, days),
    wetKg: kg(state.carbonKg + d.carbonKg * days, state.nitrogenKg + d.nitrogenKg * days),
    note: `La relación C/N llegará al mínimo (${range.min}) en unos ${days} días.`,
  }
}

export const nextReviewDate = (lastAdditionOrStart: string, renewalDays: number) => addDays(lastAdditionOrStart, renewalDays)
