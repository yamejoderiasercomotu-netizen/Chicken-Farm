import { addDays } from '@/lib/dates'

/** Gasto en pienso por mes natural (suma de importes de compras no anuladas). Incluye meses sin compras (0). */
export function monthlySpend(purchases: { date: string; total: number }[], months: number, today: string): { month: string; total: number }[] {
  const end = today.slice(0, 7)
  const keys: string[] = []
  let [y, m] = end.split('-').map(Number) as [number, number]
  for (let i = 0; i < months; i++) {
    keys.unshift(`${y}-${String(m).padStart(2, '0')}`)
    m -= 1
    if (m === 0) { m = 12; y -= 1 }
  }
  return keys.map((month) => ({ month, total: round2(purchases.filter((p) => p.date.startsWith(month)).reduce((s, p) => s + p.total, 0)) }))
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Existencias diarias (kg) acumulando movimientos hasta cada día de [from, to].
 * Los movimientos anteriores a `from` cuentan en el saldo inicial.
 */
export function stockHistory(movements: { date: string; kg: number }[], from: string, to: string): { date: string; kg: number }[] {
  let running = movements.filter((m) => m.date < from).reduce((s, m) => s + m.kg, 0)
  const byDate = new Map<string, number>()
  for (const m of movements) if (m.date >= from && m.date <= to) byDate.set(m.date, (byDate.get(m.date) ?? 0) + m.kg)
  const out: { date: string; kg: number }[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    running += byDate.get(d) ?? 0
    out.push({ date: d, kg: Math.round(running * 100) / 100 })
  }
  return out
}
