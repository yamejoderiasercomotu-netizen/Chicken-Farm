export interface EggRecord {
  date: string // YYYY-MM-DD
  collected: number
  broken: number
  defective: number
}

export interface HenChange { date: string; countAfter: number }

/** Nº de gallinas en una fecha: último cambio con fecha ≤ la dada; si no hay, el valor de reserva. */
export function henCountAt(history: HenChange[], date: string, fallback: number): number {
  let found: HenChange | undefined
  for (const h of history) {
    if (h.date <= date && (!found || h.date >= found.date)) found = h
  }
  return found ? found.countAfter : fallback
}

export const usableEggs = (r: Pick<EggRecord, 'collected' | 'broken' | 'defective'>) =>
  Math.max(0, r.collected - r.broken - r.defective)

export interface ActualStats {
  recordedDays: number
  totalCollected: number
  totalUsable: number
  totalBroken: number
  totalDefective: number
  /** Tasa real = huevos / (gallinas × días CON registro). null si no hay datos. */
  realRate: number | null
  avgDaily: number | null
  /** Huevos previstos solo en los días con registro (no se cuentan días sin registro como cero). */
  expectedOnRecordedDays: number
  /** Real − previsto (en días con registro). */
  difference: number
}

export function actualStats(
  records: EggRecord[],
  hensAt: (date: string) => number,
  expectedRateAt: (date: string) => number,
): ActualStats {
  let collected = 0, usable = 0, broken = 0, defective = 0, henDays = 0, expected = 0
  for (const r of records) {
    const hens = hensAt(r.date)
    collected += r.collected
    usable += usableEggs(r)
    broken += r.broken
    defective += r.defective
    henDays += hens
    expected += hens * expectedRateAt(r.date)
  }
  return {
    recordedDays: records.length,
    totalCollected: collected,
    totalUsable: usable,
    totalBroken: broken,
    totalDefective: defective,
    realRate: henDays > 0 ? collected / henDays : null,
    avgDaily: records.length > 0 ? collected / records.length : null,
    expectedOnRecordedDays: expected,
    difference: collected - expected,
  }
}

/** Días del intervalo [from, to] (inclusive) sin ningún registro. Distinto de un día con 0 huevos. */
export function daysWithoutRecord(records: Pick<EggRecord, 'date'>[], from: string, to: string): string[] {
  const have = new Set(records.map((r) => r.date))
  const out: string[] = []
  const d = new Date(from + 'T00:00:00Z')
  const end = new Date(to + 'T00:00:00Z')
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10)
    if (!have.has(iso)) out.push(iso)
  }
  return out
}

/** Agrega por semana ISO-like (lunes) o por mes. */
export function aggregate(records: EggRecord[], by: 'week' | 'month'): { key: string; collected: number; days: number }[] {
  const map = new Map<string, { collected: number; days: number }>()
  for (const r of records) {
    const key = by === 'month' ? r.date.slice(0, 7) : mondayOf(r.date)
    const cur = map.get(key) ?? { collected: 0, days: 0 }
    cur.collected += r.collected
    cur.days += 1
    map.set(key, cur)
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => ({ key, ...v }))
}

function mondayOf(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z')
  const shift = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - shift)
  return d.toISOString().slice(0, 10)
}
