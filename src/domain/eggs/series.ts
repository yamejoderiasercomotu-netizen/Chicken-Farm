import type { BreedProfileId } from './breeds'
import { estimateLayingRate, layingHens, ageInWeeks } from './laying'
import { henCountAt, type HenChange } from './stats'

export interface FlockInput {
  id: string
  status: 'produccion' | 'recria' | 'descanso'
  breedProfile: BreedProfileId
  henCount: number
  unproductiveCount: number
  conditionFactor: number
  birthDate: string | null
  manualRate: number | null
  history: HenChange[]
}

export interface EggInput { groupId: string; date: string; collected: number; broken: number; defective: number }

export interface DayPoint {
  date: string
  /** Huevos previstos (suma de lotes). null si ningún lote tiene datos suficientes. */
  expected: number | null
  /** Huevos recogidos; null si NO hay registro ese día (distinto de 0). */
  collected: number | null
  usable: number | null
  hens: number
}

const at = (iso: string) => new Date(iso + 'T12:00:00')

/** Tasa prevista de un lote en una fecha. null = datos insuficientes (sin fecha de nacimiento ni tasa manual). */
export function flockRateAt(f: FlockInput, date: string, latitude: number): number | null {
  if (f.status !== 'produccion') return 0
  if (f.manualRate != null) return f.manualRate
  if (!f.birthDate) return null
  return estimateLayingRate({
    breedProfile: f.breedProfile,
    ageWeeks: ageInWeeks(at(f.birthDate), at(date)),
    date: at(date),
    latitude,
    conditionFactor: f.conditionFactor,
  }).rate
}

export function flockHensAt(f: FlockInput, date: string): number {
  const first = [...f.history].sort((a, b) => a.date.localeCompare(b.date))[0]
  // Antes del primer registro del historial se asume el número inicial (la alta del lote).
  return henCountAt(f.history, date, first ? first.countAfter : f.henCount)
}

export function expectedForDay(flocks: FlockInput[], date: string, latitude: number): number | null {
  let total = 0
  let any = false
  for (const f of flocks) {
    const rate = flockRateAt(f, date, latitude)
    if (rate == null) continue
    any = true
    // Las improductivas actuales se aplican solo al presente; en fechas pasadas no hay historial de ellas.
    const hens = flockHensAt(f, date)
    total += layingHens(hens, Math.min(f.unproductiveCount, hens)) * rate
  }
  return any ? total : null
}

export function buildDailySeries(
  flocks: FlockInput[], eggs: EggInput[], from: string, to: string, latitude: number,
): DayPoint[] {
  const byDate = new Map<string, EggInput[]>()
  for (const e of eggs) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])
  const out: DayPoint[] = []
  const d = new Date(from + 'T00:00:00Z')
  const end = new Date(to + 'T00:00:00Z')
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10)
    const recs = byDate.get(date)
    out.push({
      date,
      expected: expectedForDay(flocks, date, latitude),
      collected: recs ? recs.reduce((s, r) => s + r.collected, 0) : null,
      usable: recs ? recs.reduce((s, r) => s + Math.max(0, r.collected - r.broken - r.defective), 0) : null,
      hens: flocks.reduce((s, f) => s + flockHensAt(f, date), 0),
    })
  }
  return out
}

/** Resumen sobre días CON registro únicamente. */
export function summarize(points: DayPoint[]) {
  const rec = points.filter((p) => p.collected != null)
  const collected = rec.reduce((s, p) => s + (p.collected ?? 0), 0)
  const usable = rec.reduce((s, p) => s + (p.usable ?? 0), 0)
  const henDays = rec.reduce((s, p) => s + p.hens, 0)
  const expectedKnown = rec.filter((p) => p.expected != null)
  const expected = expectedKnown.reduce((s, p) => s + (p.expected ?? 0), 0)
  const collectedWhereExpected = expectedKnown.reduce((s, p) => s + (p.collected ?? 0), 0)
  return {
    recordedDays: rec.length,
    missingDays: points.length - rec.length,
    collected,
    usable,
    realRate: henDays > 0 ? collected / henDays : null,
    expected: expectedKnown.length ? expected : null,
    difference: expectedKnown.length ? collectedWhereExpected - expected : null,
  }
}

export interface AggregatedPoint {
  key: string
  expected: number | null
  collected: number | null
  recordedDays: number
  realRate: number | null
}

/** Agrega por semana (lunes) o mes comparando previsto y real solo en los días con registro. */
export function aggregatePoints(points: DayPoint[], by: 'week' | 'month'): AggregatedPoint[] {
  const groups = new Map<string, DayPoint[]>()
  for (const p of points) {
    let key = p.date.slice(0, 7)
    if (by === 'week') {
      const d = new Date(p.date + 'T00:00:00Z')
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
      key = d.toISOString().slice(0, 10)
    }
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, pts]) => {
    const s = summarize(pts)
    return {
      key,
      expected: s.expected,
      collected: s.recordedDays > 0 ? s.collected : null,
      recordedDays: s.recordedDays,
      realRate: s.realRate,
    }
  })
}
