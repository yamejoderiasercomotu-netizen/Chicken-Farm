const DAYS_PER_MONTH = 365 / 12

/** Consumo diario (kg) = gallinas × consumo individual (g) / 1000. */
export const dailyFeedKg = (hens: number, gramsPerHen: number) => (hens * gramsPerHen) / 1000

export interface FeedProjection { daily: number; weekly: number; monthly: number; annual: number }

export function feedProjection(hens: number, gramsPerHen: number): FeedProjection {
  const daily = dailyFeedKg(hens, gramsPerHen)
  return { daily, weekly: daily * 7, monthly: daily * DAYS_PER_MONTH, annual: daily * 365 }
}

export type BirdType = 'ponedoras' | 'recria' | 'pollitas'

export interface IntakeRecommendation { typical: number; min: number; max: number }

/**
 * Ingesta orientativa (g/gallina/día) según tipo de ave y edad.
 * ESTIMACIÓN: rangos habituales de manuales de manejo de estirpes comerciales;
 * varían con la estirpe, la temperatura y la energía del pienso. Siempre editable.
 */
export function recommendedIntake(birdType: BirdType, ageWeeks: number | null): IntakeRecommendation {
  if (birdType === 'ponedoras') return { typical: 115, min: 100, max: 130 }
  const w = ageWeeks ?? (birdType === 'pollitas' ? 4 : 12)
  if (birdType === 'pollitas') {
    const t = Math.min(1, Math.max(0, w / 8))
    const typical = 10 + t * 40 // 10 g (1ª semana) → 50 g (8 semanas)
    return { typical, min: typical * 0.85, max: typical * 1.15 }
  }
  const t = Math.min(1, Math.max(0, (w - 8) / 10))
  const typical = 50 + t * 50 // 50 g (8 sem.) → 100 g (18 sem.)
  return { typical, min: typical * 0.85, max: typical * 1.15 }
}

export type IntakeStatus = 'bajo' | 'normal' | 'alto'
export const intakeStatus = (g: number, rec: Pick<IntakeRecommendation, 'min' | 'max'>): IntakeStatus =>
  g < rec.min ? 'bajo' : g > rec.max ? 'alto' : 'normal'

export const weightedPricePerKg = (purchases: { quantityKg: number; totalPrice: number }[]): number | null => {
  const kg = purchases.reduce((s, p) => s + p.quantityKg, 0)
  return kg > 0 ? purchases.reduce((s, p) => s + p.totalPrice, 0) / kg : null
}

/**
 * Coste por huevo aprovechable, solo en los días en que hay registro de consumo Y de huevos
 * (para no comparar periodos distintos). null si no hay solape o precio.
 */
export function costPerEgg(
  consumedKgByDate: Record<string, number>,
  usableEggsByDate: Record<string, number>,
  pricePerKg: number | null,
): { costPerEgg: number; days: number; kg: number; eggs: number } | null {
  if (pricePerKg == null) return null
  let kg = 0, eggs = 0, days = 0
  for (const [date, k] of Object.entries(consumedKgByDate)) {
    const e = usableEggsByDate[date]
    if (e == null) continue
    kg += k; eggs += e; days += 1
  }
  if (days === 0 || eggs === 0) return null
  return { costPerEgg: (kg * pricePerKg) / eggs, days, kg, eggs }
}
