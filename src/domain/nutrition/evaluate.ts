import {
  ADDITIVE_FLAGS, INGREDIENT_FLAGS, NUTRIENTS, REFERENCES, type NutrientKey, type Range, type Stage,
} from './references'

export type Origin = 'declarado' | 'inferido' | 'desconocido'

export interface Field { value: number | null; origin: Origin }
export type Composition = Record<NutrientKey, Field> & { ash: Field }
export interface IngredientInput { name: string; inclusionPct: number | null; origin: Origin }

export interface AnalysisInput {
  stage: Stage
  composition: Composition
  ingredients: IngredientInput[]
  additives: string[]
}

export type Category = 'optimo' | 'aceptable' | 'incompleto' | 'no_recomendado'
export type Verdict = 'adecuado' | 'bajo' | 'alto' | 'muy_bajo' | 'muy_alto' | 'sin_dato'

export interface NutrientAssessment {
  key: NutrientKey
  label: string
  unit: string
  value: number | null
  origin: Origin
  range: Range
  adequacy: number | null // 0-100
  verdict: Verdict
}

export interface Evaluation {
  category: Category
  /** null si faltan datos esenciales: no se calcula una puntuación engañosa. */
  score: number | null
  /** Parte del peso nutricional evaluado con datos reales (0-1). */
  coverage: number
  confidence: 'alta' | 'media' | 'baja'
  nutrients: NutrientAssessment[]
  strengths: string[]
  deficiencies: string[]
  excesses: string[]
  attention: { label: string; severity: 'atencion' | 'critico'; note: string }[]
  recommendations: string[]
  missingEssential: NutrientKey[]
  notes: string[]
}

export const emptyField = (): Field => ({ value: null, origin: 'desconocido' })
export const emptyComposition = (): Composition => ({
  protein: emptyField(), energy: emptyField(), calcium: emptyField(), phosphorus: emptyField(), lysine: emptyField(),
  methionine: emptyField(), fiber: emptyField(), sodium: emptyField(), fat: emptyField(), ash: emptyField(),
})

/** Adecuación 0-100: 100 en la zona óptima, decae linealmente hasta 0 en el límite absoluto. */
export function adequacy(value: number, r: Range): number {
  if (value >= r.optMin && value <= r.optMax) return 100
  if (value < r.optMin) return value <= r.absMin ? 0 : (100 * (value - r.absMin)) / (r.optMin - r.absMin)
  return value >= r.absMax ? 0 : (100 * (r.absMax - value)) / (r.absMax - r.optMax)
}

export function verdictFor(value: number, r: Range): Verdict {
  if (value < r.absMin) return 'muy_bajo'
  if (value < r.optMin) return 'bajo'
  if (value > r.absMax) return 'muy_alto'
  if (value > r.optMax) return 'alto'
  return 'adecuado'
}

const round1 = (n: number) => Math.round(n * 10) / 10
const fmt = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 2 })

export function evaluateFeed(input: AnalysisInput): Evaluation {
  const ref = REFERENCES[input.stage]
  const keys = Object.keys(NUTRIENTS) as NutrientKey[]
  const notes: string[] = []

  const nutrients: NutrientAssessment[] = keys.map((key) => {
    const f = input.composition[key]
    const known = f.origin !== 'desconocido' && f.value != null && Number.isFinite(f.value)
    const range = ref[key]
    return {
      key, label: NUTRIENTS[key].label, unit: NUTRIENTS[key].unit,
      value: known ? f.value : null, origin: known ? f.origin : 'desconocido', range,
      adequacy: known ? adequacy(f.value as number, range) : null,
      verdict: known ? verdictFor(f.value as number, range) : 'sin_dato',
    }
  })

  const totalWeight = keys.reduce((s, k) => s + NUTRIENTS[k].weight, 0)
  const evaluated = nutrients.filter((n) => n.adequacy != null)
  const evaluatedWeight = evaluated.reduce((s, n) => s + NUTRIENTS[n.key].weight, 0)
  const coverage = evaluatedWeight / totalWeight
  const missingEssential = keys.filter((k) => NUTRIENTS[k].essential && nutrients.find((n) => n.key === k)?.verdict === 'sin_dato')

  const strengths: string[] = []
  const deficiencies: string[] = []
  const excesses: string[] = []
  for (const n of evaluated) {
    const target = `${fmt(n.range.optMin)}–${fmt(n.range.optMax)} ${n.unit}`
    const val = `${fmt(n.value as number)} ${n.unit}`
    if (n.verdict === 'adecuado') strengths.push(`${n.label} adecuado (${val}; referencia ${target}).`)
    else if (n.verdict === 'bajo' || n.verdict === 'muy_bajo')
      deficiencies.push(`${n.label} ${n.verdict === 'muy_bajo' ? 'muy ' : ''}bajo: ${val} (referencia ${target}).`)
    else excesses.push(`${n.label} ${n.verdict === 'muy_alto' ? 'muy ' : ''}alto: ${val} (referencia ${target}).`)
  }

  // Ingredientes y aditivos a vigilar: por su naturaleza, nunca por su posición en la lista.
  const attention: Evaluation['attention'] = []
  for (const ing of input.ingredients) {
    for (const f of INGREDIENT_FLAGS) {
      if (f.pattern.test(ing.name)) attention.push({ label: `${f.label} (${ing.name})`, severity: f.severity, note: f.note })
    }
  }
  for (const add of input.additives) {
    for (const f of ADDITIVE_FLAGS) {
      if (f.pattern.test(add) && f.stages.includes(input.stage)) attention.push({ label: `${f.label} (${add})`, severity: f.severity, note: f.note })
    }
  }
  const inclusionSum = input.ingredients.reduce((s, i) => s + (i.inclusionPct ?? 0), 0)
  if (inclusionSum > 100.5) notes.push(`Los porcentajes de inclusión suman ${fmt(inclusionSum)} %, más de 100 %: revisa la transcripción.`)
  if (input.ingredients.length > 0 && input.ingredients.every((i) => i.inclusionPct == null)) {
    notes.push('La etiqueta no declara porcentajes de inclusión; no se han inferido. La lista de ingredientes (ordenada por peso) no basta por sí sola para juzgar el pienso.')
  }

  const criticalNutrient = evaluated.some((n) => n.verdict === 'muy_bajo' || n.verdict === 'muy_alto')
  const criticalFlag = attention.some((a) => a.severity === 'critico')

  // Puntuación: media ponderada de adecuaciones con datos reales, con pequeña deducción por ingredientes a vigilar (ESTIMACIÓN).
  let score: number | null = null
  if (missingEssential.length === 0 && evaluated.length > 0) {
    const base = evaluated.reduce((s, n) => s + (n.adequacy as number) * NUTRIENTS[n.key].weight, 0) / evaluatedWeight
    const deduction = Math.min(15, attention.reduce((s, a) => s + (a.severity === 'critico' ? 8 : 3), 0))
    score = Math.max(0, round1(base - deduction))
  }

  let category: Category
  if (criticalNutrient || criticalFlag) category = 'no_recomendado'
  else if (missingEssential.length > 0 || coverage < 0.6) category = 'incompleto'
  else if ((score ?? 0) >= 85) category = 'optimo'
  else if ((score ?? 0) >= 65) category = 'aceptable'
  else category = 'no_recomendado'

  if (missingEssential.length > 0) {
    notes.push(`No se puede hacer una evaluación completa: faltan ${missingEssential.map((k) => NUTRIENTS[k].label.toLowerCase()).join(', ')}. No se ha calculado puntuación.`)
  } else if (coverage < 0.6) {
    notes.push('Faltan demasiados datos opcionales para una evaluación fiable.')
  }
  const absent = nutrients.filter((n) => n.verdict === 'sin_dato' && !NUTRIENTS[n.key].essential).map((n) => n.label.toLowerCase())
  if (absent.length > 0) notes.push(`Sin dato (no evaluado, no se ha supuesto ningún valor): ${absent.join(', ')}.`)
  if (input.composition.phosphorus.value != null) {
    notes.push('El fósforo de la etiqueta es total: parte está en forma de fitato y no es disponible para el ave, por lo que no se puede calcular el fósforo disponible sin datos adicionales.')
  }

  const inferred = nutrients.some((n) => n.origin === 'inferido')
  const confidence: Evaluation['confidence'] =
    missingEssential.length > 0 || coverage < 0.6 ? 'baja' : inferred || coverage < 0.9 ? 'media' : 'alta'

  const recommendations: string[] = []
  if (deficiencies.length > 0 || excesses.length > 0) {
    recommendations.push('Antes de añadir suplementos o cambiar la dieta, evalúa la ración completa (pienso, cereal, restos y pasto que consumen las aves): un desequilibrio del pienso puede compensarse o agravarse con lo demás.')
  }
  const cal = nutrients.find((n) => n.key === 'calcium')
  if (cal && (cal.verdict === 'bajo' || cal.verdict === 'muy_bajo') && (input.stage === 'puesta')) {
    recommendations.push('Calcio bajo para ponedoras en producción: puede afectar a la calidad de la cáscara y a la salud ósea. Valora un pienso formulado para puesta antes de recurrir a suplementos.')
  }
  if (cal && (cal.verdict === 'alto' || cal.verdict === 'muy_alto') && (input.stage === 'recria' || input.stage === 'pollitas')) {
    recommendations.push('Calcio alto para aves en crecimiento: puede dañar el riñón. Este pienso es más apropiado para ponedoras en producción.')
  }
  if (attention.some((a) => a.severity === 'critico')) recommendations.push('Hay aditivos o ingredientes críticos para esta etapa (ver «Ingredientes que merecen atención»). Consulta con tu veterinario o proveedor antes de usarlo.')
  if (missingEssential.length > 0) recommendations.push('Completa los datos que faltan (están en la etiqueta del saco o en la ficha técnica del fabricante) para obtener una evaluación completa.')
  if (category === 'optimo' || category === 'aceptable') recommendations.push('La puntuación es orientativa: se basa solo en la composición declarada, no en la digestibilidad ni la calidad real de las materias primas.')

  return { category, score, coverage, confidence, nutrients, strengths, deficiencies, excesses, attention, recommendations, missingEssential, notes }
}

export const CATEGORY_LABELS: Record<Category, string> = {
  optimo: 'Óptimo', aceptable: 'Aceptable', incompleto: 'Incompleto', no_recomendado: 'No recomendado',
}
