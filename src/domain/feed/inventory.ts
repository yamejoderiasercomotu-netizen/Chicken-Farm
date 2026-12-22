import { addDays } from '@/lib/dates'

export type MovementType = 'compra' | 'consumo' | 'ajuste' | 'perdida'

export interface Movement { feedTypeId: string; type: MovementType; kg: number; date: string }

/** El stock es la suma de los movimientos (compras +, consumos y pérdidas −, ajustes ±). */
export function stockKg(movements: Movement[], feedTypeId?: string): number {
  return movements.reduce((s, m) => (feedTypeId && m.feedTypeId !== feedTypeId ? s : s + m.kg), 0)
}

export function stockBreakdown(movements: Movement[], feedTypeId?: string): Record<MovementType, number> {
  const out: Record<MovementType, number> = { compra: 0, consumo: 0, ajuste: 0, perdida: 0 }
  for (const m of movements) if (!feedTypeId || m.feedTypeId === feedTypeId) out[m.type] += m.kg
  return out
}

/** Días restantes = existencias / consumo diario previsto. null si no hay consumo previsto. */
export const daysRemaining = (stock: number, dailyKg: number): number | null =>
  dailyKg > 0 ? Math.max(0, stock) / dailyKg : null

export interface Depletion {
  days: number
  /** Último día completo con pienso: hoy + días enteros restantes. */
  depletionDate: string
  /** Fecha para hacer el pedido = agotamiento − margen − plazo de entrega (nunca anterior a hoy). */
  buyDate: string
  buyOverdue: boolean
}

export function depletionForecast(stock: number, dailyKg: number, today: string, marginDays: number, deliveryDays: number): Depletion | null {
  const days = daysRemaining(stock, dailyKg)
  if (days == null) return null
  const depletionDate = addDays(today, Math.floor(days))
  const rawBuy = addDays(depletionDate, -(marginDays + deliveryDays))
  const buyOverdue = rawBuy < today
  return { days, depletionDate, buyDate: buyOverdue ? today : rawBuy, buyOverdue }
}

/** Cantidad recomendada = consumo × días de cobertura deseados − existencias (≥ 0). */
export const recommendedPurchaseKg = (stock: number, dailyKg: number, coverDays: number) =>
  Math.max(0, dailyKg * coverDays - Math.max(0, stock))

export interface Lot { id: string; date: string; quantityKg: number; expiryDate: string | null }
export interface LotRemaining extends Lot { remainingKg: number }

/**
 * Reparto FIFO del consumo total entre lotes (los más antiguos se gastan primero).
 * Es una aproximación: sirve para saber qué lotes quedan en almacén y vigilar su caducidad.
 */
export function fifoRemaining(lots: Lot[], totalOutKg: number): LotRemaining[] {
  let out = Math.max(0, totalOutKg)
  return [...lots]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => {
      const used = Math.min(l.quantityKg, out)
      out -= used
      return { ...l, remainingKg: l.quantityKg - used }
    })
}

const esDate = (iso: string) => iso.split('-').reverse().join('/')
const esKg = (n: number) => n.toFixed(1).replace('.', ',')

export type AlertSeverity = 'aviso' | 'critica'
export interface FeedAlert {
  code: 'agotado' | 'proximo_agotamiento' | 'compra_recomendada' | 'existencias_bajas' | 'caducado' | 'caduca_pronto' | 'stock_negativo'
  severity: AlertSeverity
  message: string
}

export function feedAlerts(p: {
  stockKg: number
  dailyKg: number
  today: string
  marginDays: number
  deliveryDays: number
  lots: LotRemaining[]
  expirySoonDays?: number
}): FeedAlert[] {
  const out: FeedAlert[] = []
  if (p.stockKg < -0.005) {
    out.push({ code: 'stock_negativo', severity: 'critica', message: 'Las existencias salen negativas: falta registrar una compra o hay que hacer un ajuste.' })
  }
  const f = depletionForecast(p.stockKg, p.dailyKg, p.today, p.marginDays, p.deliveryDays)
  if (f) {
    if (p.stockKg <= 0) out.push({ code: 'agotado', severity: 'critica', message: 'No quedan existencias de pienso.' })
    else if (f.days <= p.deliveryDays) out.push({ code: 'proximo_agotamiento', severity: 'critica', message: `El pienso se agotará en ${Math.floor(f.days)} día(s), antes de que llegue un pedido.` })
    else {
      if (f.days <= p.marginDays) out.push({ code: 'existencias_bajas', severity: 'aviso', message: `Existencias bajas: quedan ${Math.floor(f.days)} días, por debajo del margen de ${p.marginDays}.` })
      if (f.buyOverdue) out.push({ code: 'compra_recomendada', severity: 'aviso', message: 'Es el momento de pedir pienso para no quedarte sin existencias.' })
    }
  }
  const soon = p.expirySoonDays ?? 30
  const limit = addDays(p.today, soon)
  for (const l of p.lots) {
    if (!l.expiryDate || l.remainingKg <= 0.005) continue
    if (l.expiryDate < p.today) out.push({ code: 'caducado', severity: 'critica', message: `Lote con caducidad ${esDate(l.expiryDate)} (quedan ≈ ${esKg(l.remainingKg)} kg): no usar.` })
    else if (l.expiryDate <= limit) out.push({ code: 'caduca_pronto', severity: 'aviso', message: `Lote que caduca el ${esDate(l.expiryDate)} (quedan ≈ ${esKg(l.remainingKg)} kg).` })
  }
  return out
}
