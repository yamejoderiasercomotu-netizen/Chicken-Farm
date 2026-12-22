/**
 * Perfiles de puesta por tipo de estirpe.
 *
 * ESTIMACIÓN: valores orientativos basados en el comportamiento típico descrito en
 * los catálogos de estirpes comerciales y en la literatura avícola general.
 * No son datos de una estirpe concreta: el usuario puede (y debe) fijar su tasa real
 * manualmente cuando disponga de datos propios.
 */
export type BreedProfileId = 'hibrida_comercial' | 'ligera' | 'rustica_mixta' | 'pesada'

export interface BreedProfile {
  id: BreedProfileId
  label: string
  /** Semana de vida en que empieza la puesta. */
  startWeek: number
  /** Semana de vida del pico de puesta. */
  peakWeek: number
  /** Tasa en el pico (0-1). */
  peakRate: number
  /** Pérdida de tasa por semana tras el pico (fracción, p. ej. 0.0035 = 0,35 puntos/semana). */
  declinePerWeek: number
  /** Tasa mínima a la que se limita la curva. */
  floorRate: number
}

export const BREED_PROFILES: Record<BreedProfileId, BreedProfile> = {
  hibrida_comercial: {
    id: 'hibrida_comercial', label: 'Híbrida comercial (ISA, Lohmann, Hy-Line…)',
    startWeek: 18, peakWeek: 30, peakRate: 0.93, declinePerWeek: 0.0035, floorRate: 0.3,
  },
  ligera: {
    id: 'ligera', label: 'Raza ligera (Leghorn, Castellana…)',
    startWeek: 19, peakWeek: 30, peakRate: 0.85, declinePerWeek: 0.004, floorRate: 0.25,
  },
  rustica_mixta: {
    id: 'rustica_mixta', label: 'Rústica / mixta (Sussex, Plymouth, cruces…)',
    startWeek: 22, peakWeek: 32, peakRate: 0.75, declinePerWeek: 0.004, floorRate: 0.2,
  },
  pesada: {
    id: 'pesada', label: 'Raza pesada (Brahma, Orpington…)',
    startWeek: 26, peakWeek: 36, peakRate: 0.55, declinePerWeek: 0.004, floorRate: 0.15,
  },
}

export const BREED_PROFILE_LIST = Object.values(BREED_PROFILES)
