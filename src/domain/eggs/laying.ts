import { BREED_PROFILES, type BreedProfileId } from './breeds'

const DAYS_PER_MONTH = 365 / 12

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Tasa de puesta (0-1) solo por edad, según el perfil de la estirpe. */
export function ageRate(profileId: BreedProfileId, ageWeeks: number): number {
  const p = BREED_PROFILES[profileId]
  if (ageWeeks < p.startWeek) return 0
  if (ageWeeks <= p.peakWeek) {
    // rampa lineal desde ~5 % al inicio hasta el pico
    const t = (ageWeeks - p.startWeek) / (p.peakWeek - p.startWeek)
    return 0.05 + t * (p.peakRate - 0.05)
  }
  return Math.max(p.floorRate, p.peakRate - (ageWeeks - p.peakWeek) * p.declinePerWeek)
}

/** Horas de luz solar según fecha y latitud (modelo astronómico simple, sin refracción). */
export function daylightHours(date: Date, latitudeDeg: number): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0)
  const dayOfYear = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / 86400000)
  const decl = 0.409 * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365)
  const lat = (latitudeDeg * Math.PI) / 180
  const x = clamp(-Math.tan(lat) * Math.tan(decl), -1, 1)
  return (24 / Math.PI) * Math.acos(x)
}

/** ESTIMACIÓN: ≥14 h de luz → 1; ≤10 h → 0,70; lineal entre ambas. */
export function lightFactor(hours: number): number {
  return clamp(0.7 + ((hours - 10) / 4) * 0.3, 0.7, 1)
}

/** ESTIMACIÓN: óptimo 10-27 °C; por debajo -1 %/°C (mín 0,8); por encima -2 %/°C (mín 0,7). */
export function temperatureFactor(tempC: number | null | undefined): number {
  if (tempC == null) return 1
  if (tempC < 10) return Math.max(0.8, 1 - 0.01 * (10 - tempC))
  if (tempC > 27) return Math.max(0.7, 1 - 0.02 * (tempC - 27))
  return 1
}

export interface RateInput {
  breedProfile: BreedProfileId
  ageWeeks: number
  date: Date
  latitude: number
  temperatureC?: number | null
  /** Factor combinado de estado nutricional y sanitario (0-1). 1 = sin penalización. */
  conditionFactor?: number
  /** Tasa fijada por el usuario con datos reales; si existe, sustituye al modelo. */
  manualRate?: number | null
}

export interface RateResult {
  rate: number
  isManual: boolean
  components: { age: number; light: number; temperature: number; condition: number; daylightHours: number }
}

export function estimateLayingRate(input: RateInput): RateResult {
  const hours = daylightHours(input.date, input.latitude)
  const age = ageRate(input.breedProfile, input.ageWeeks)
  const light = lightFactor(hours)
  const temperature = temperatureFactor(input.temperatureC)
  const condition = clamp(input.conditionFactor ?? 1, 0, 1)
  const components = { age, light, temperature, condition, daylightHours: hours }
  if (input.manualRate != null) return { rate: clamp(input.manualRate, 0, 1), isManual: true, components }
  return { rate: clamp(age * light * temperature * condition, 0, 1), isManual: false, components }
}

/** Huevos diarios = gallinas ponedoras × tasa de puesta diaria. */
export const dailyEggs = (layingHens: number, rate: number) => layingHens * rate

/** Gallinas realmente ponedoras: total menos las temporalmente improductivas. */
export const layingHens = (total: number, unproductive = 0) => Math.max(0, total - Math.max(0, unproductive))

export interface Projection { daily: number; weekly: number; monthly: number; annual: number }

export function project(layingHensCount: number, rate: number): Projection {
  const daily = dailyEggs(layingHensCount, rate)
  return { daily, weekly: daily * 7, monthly: daily * DAYS_PER_MONTH, annual: daily * 365 }
}

/** Multiplicadores de escenario (ESTIMACIÓN, configurables). El optimista se limita a tasa ≤ 1. */
export const DEFAULT_SCENARIOS = { conservador: 0.9, esperado: 1, optimista: 1.05 } as const

export function scenarios(layingHensCount: number, rate: number, multipliers: Record<string, number> = DEFAULT_SCENARIOS) {
  const out: Record<string, Projection & { rate: number }> = {}
  for (const [name, m] of Object.entries(multipliers)) {
    const r = clamp(rate * m, 0, 1)
    out[name] = { rate: r, ...project(layingHensCount, r) }
  }
  return out as Record<keyof typeof DEFAULT_SCENARIOS, Projection & { rate: number }>
}

export function ageInWeeks(birthDate: Date, onDate: Date): number {
  return Math.max(0, (onDate.getTime() - birthDate.getTime()) / (7 * 86400000))
}
