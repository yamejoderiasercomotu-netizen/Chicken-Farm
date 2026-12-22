/**
 * Estimación de deyecciones (materia seca, C, N, humedad) con intervalo min-central-max.
 *
 * ESTIMACIÓN: los coeficientes son órdenes de magnitud habituales en la literatura sobre gallinaza; varían mucho con la
 * dieta, el manejo, la temperatura y la ventilación. Por eso todo se devuelve como intervalo y deben sustituirse por datos
 * propios (análisis de laboratorio) cuando existan. Las deyecciones NO se tratan como nitrógeno puro: se estiman con un
 * balance de N (ingerido − huevos − retenido) y una composición técnica.
 */
export type BirdType = 'ponedoras' | 'recria' | 'pollitas'

export interface Triple { min: number; central: number; max: number }
const t = (min: number, central: number, max: number): Triple => ({ min, central, max })

export interface ManureCoefficients {
  /** Materia seca del pienso, fracción. */
  feedDryMatter: number
  /** Materia seca excretada como fracción de la materia seca ingerida. */
  excretaDmFraction: Triple
  /** Carbono, fracción de la materia seca de las deyecciones. */
  carbonFractionDM: Triple
  /** Materia seca de las deyecciones frescas, fracción. */
  freshDmFraction: Triple
  /** Fracción del N excretado que se pierde por volatilización (amoniaco) mientras está en la cama. */
  nLossFraction: Triple
  /** N por huevo (g): ≈ 60 g de huevo × 12,5 % de proteína / 6,25. */
  eggNitrogenG: number
  /** N retenido en el cuerpo por ave y día (g): crecimiento. */
  retainedNitrogenGPerDay: number
  /** Proteína bruta supuesta si no se conoce la del pienso. */
  defaultCrudeProtein: Triple
}

export const MANURE_COEFFICIENTS: Record<BirdType, ManureCoefficients> = {
  ponedoras: {
    feedDryMatter: 0.88, excretaDmFraction: t(0.27, 0.32, 0.38), carbonFractionDM: t(0.30, 0.33, 0.38),
    freshDmFraction: t(0.2, 0.25, 0.3), nLossFraction: t(0.15, 0.3, 0.5), eggNitrogenG: 1.2,
    retainedNitrogenGPerDay: 0, defaultCrudeProtein: t(15, 17, 19),
  },
  recria: {
    feedDryMatter: 0.88, excretaDmFraction: t(0.27, 0.32, 0.38), carbonFractionDM: t(0.30, 0.33, 0.38),
    freshDmFraction: t(0.2, 0.25, 0.3), nLossFraction: t(0.15, 0.3, 0.5), eggNitrogenG: 0,
    retainedNitrogenGPerDay: 0.3, defaultCrudeProtein: t(15, 17, 19),
  },
  pollitas: {
    feedDryMatter: 0.88, excretaDmFraction: t(0.27, 0.32, 0.38), carbonFractionDM: t(0.30, 0.33, 0.38),
    freshDmFraction: t(0.2, 0.25, 0.3), nLossFraction: t(0.15, 0.3, 0.5), eggNitrogenG: 0,
    retainedNitrogenGPerDay: 0.2, defaultCrudeProtein: t(19, 20.5, 22),
  },
}

export interface ManureInput {
  birdType: BirdType
  /** Suma de gallinas presentes cada día del periodo (gallinas × días). */
  henDays: number
  /** Consumo de pienso por gallina y día (g). */
  gramsPerHenDay: number
  /** Proteína bruta del pienso (%). null = desconocida: se usa un rango supuesto y se avisa. */
  crudeProteinPct: number | null
  /** Huevos por gallina y día (0-1). */
  eggsPerHenDay: number
}

export interface ManureEstimate {
  dmKg: Triple
  carbonKg: Triple
  nitrogenKg: Triple
  moistureKg: Triple
  freshKg: Triple
  /** C/N de las deyecciones solas (intervalo). */
  cn: Triple | null
  uncertainty: 'baja' | 'media' | 'alta'
  assumptions: string[]
}

export function manureEstimate(input: ManureInput, coeffs: ManureCoefficients = MANURE_COEFFICIENTS[input.birdType]): ManureEstimate {
  const assumptions: string[] = []
  const days = Math.max(0, input.henDays)
  const cp = input.crudeProteinPct != null ? t(input.crudeProteinPct, input.crudeProteinPct, input.crudeProteinPct) : coeffs.defaultCrudeProtein
  if (input.crudeProteinPct == null) {
    assumptions.push(`Proteína del pienso desconocida: se ha supuesto ${cp.min}-${cp.max} % (central ${cp.central} %). Analiza el pienso para afinar.`)
  }
  assumptions.push('Coeficientes de excreción, carbono y pérdida de nitrógeno: estimaciones orientativas, no mediciones.')

  const feedDmG = input.gramsPerHenDay * coeffs.feedDryMatter // g MS/ave/día
  const eggN = input.eggsPerHenDay * coeffs.eggNitrogenG
  const excretedN = (pct: number) => Math.max(0, (input.gramsPerHenDay * (pct / 100)) / 6.25 - eggN - coeffs.retainedNitrogenGPerDay) // g N/ave/día

  const toKg = (gPerHenDay: number) => (gPerHenDay * days) / 1000
  const dm: Triple = t(
    toKg(feedDmG * coeffs.excretaDmFraction.min), toKg(feedDmG * coeffs.excretaDmFraction.central), toKg(feedDmG * coeffs.excretaDmFraction.max),
  )
  const carbon: Triple = t(dm.min * coeffs.carbonFractionDM.min, dm.central * coeffs.carbonFractionDM.central, dm.max * coeffs.carbonFractionDM.max)
  // N que queda en la cama: lo excretado menos lo que se volatiliza. Extremos: poca excreción y mucha pérdida / lo contrario.
  const nitrogen: Triple = t(
    toKg(excretedN(cp.min) * (1 - coeffs.nLossFraction.max)),
    toKg(excretedN(cp.central) * (1 - coeffs.nLossFraction.central)),
    toKg(excretedN(cp.max) * (1 - coeffs.nLossFraction.min)),
  )
  const moisture = (d: number, f: number) => d * (1 / f - 1)
  const moistureKg: Triple = t(moisture(dm.min, coeffs.freshDmFraction.max), moisture(dm.central, coeffs.freshDmFraction.central), moisture(dm.max, coeffs.freshDmFraction.min))
  const freshKg: Triple = t(dm.min + moistureKg.min, dm.central + moistureKg.central, dm.max + moistureKg.max)

  const cn = nitrogen.central > 0 && nitrogen.min > 0 && nitrogen.max > 0
    ? t(carbon.min / nitrogen.max, carbon.central / nitrogen.central, carbon.max / nitrogen.min) : null
  const width = cn ? (cn.max - cn.min) / cn.central : Infinity
  return { dmKg: dm, carbonKg: carbon, nitrogenKg: nitrogen, moistureKg, freshKg, cn, uncertainty: width < 0.5 ? 'baja' : width < 1.2 ? 'media' : 'alta', assumptions }
}

export const scaleTriple = (x: Triple, k: number): Triple => t(x.min * k, x.central * k, x.max * k)
