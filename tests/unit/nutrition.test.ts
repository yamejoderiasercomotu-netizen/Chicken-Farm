import { describe, expect, it } from 'vitest'
import { adequacy, emptyComposition, evaluateFeed, REFERENCES, verdictFor, type AnalysisInput, type Composition } from '@/domain/nutrition'

const d = (value: number) => ({ value, origin: 'declarado' as const })

function comp(over: Partial<Record<keyof Composition, number>>): Composition {
  const c = emptyComposition()
  for (const [k, v] of Object.entries(over)) c[k as keyof Composition] = d(v as number)
  return c
}

const goodLayer: Composition = comp({ protein: 17.5, energy: 2750, calcium: 3.9, phosphorus: 0.6, lysine: 0.85, methionine: 0.42, fiber: 4, sodium: 0.17, fat: 4.5 })
const base = (over: Partial<AnalysisInput> = {}): AnalysisInput => ({ stage: 'puesta', composition: goodLayer, ingredients: [], additives: [], ...over })

describe('adecuación por nutriente', () => {
  const r = REFERENCES.puesta.protein // opt 16–18,5 · abs 13,5–22
  it('100 en la zona óptima', () => {
    expect(adequacy(17, r)).toBe(100)
    expect(adequacy(16, r)).toBe(100)
    expect(adequacy(18.5, r)).toBe(100)
  })
  it('decae linealmente hasta 0 en el límite absoluto', () => {
    expect(adequacy(15, r)).toBeCloseTo(60, 6) // (15−13,5)/(16−13,5)
    expect(adequacy(13.5, r)).toBe(0)
    expect(adequacy(10, r)).toBe(0)
    expect(adequacy(20.25, r)).toBeCloseTo(50, 6) // (22−20,25)/(22−18,5)
    expect(adequacy(25, r)).toBe(0)
  })
  it('veredictos', () => {
    expect(verdictFor(17, r)).toBe('adecuado')
    expect(verdictFor(15, r)).toBe('bajo')
    expect(verdictFor(12, r)).toBe('muy_bajo')
    expect(verdictFor(20, r)).toBe('alto')
    expect(verdictFor(23, r)).toBe('muy_alto')
  })
})

describe('evaluación del pienso', () => {
  it('pienso de puesta completo y equilibrado → ÓPTIMO 100', () => {
    const e = evaluateFeed(base())
    expect(e.category).toBe('optimo')
    expect(e.score).toBe(100)
    expect(e.coverage).toBe(1)
    expect(e.confidence).toBe('alta')
    expect(e.deficiencies).toEqual([])
  })
  it('calcio de 1 % en ponedoras → NO RECOMENDADO (desequilibrio importante)', () => {
    const e = evaluateFeed(base({ composition: comp({ protein: 17.5, calcium: 1, phosphorus: 0.6 }) }))
    expect(e.category).toBe('no_recomendado')
    expect(e.deficiencies.join(' ')).toMatch(/Calcio muy bajo/)
  })
  it('el mismo pienso de puesta en pollitas es no recomendado por exceso de calcio', () => {
    const e = evaluateFeed(base({ stage: 'pollitas' }))
    expect(e.category).toBe('no_recomendado')
    expect(e.excesses.join(' ')).toMatch(/Calcio muy alto/)
    expect(e.recommendations.join(' ')).toMatch(/riñón/)
  })
  it('faltan datos esenciales → INCOMPLETO, sin puntuación y sin inventar valores', () => {
    const e = evaluateFeed(base({ composition: comp({ protein: 17.5, phosphorus: 0.6 }) }))
    expect(e.category).toBe('incompleto')
    expect(e.score).toBeNull()
    expect(e.missingEssential).toEqual(['calcium'])
    expect(e.nutrients.find((n) => n.key === 'calcium')?.value).toBeNull()
    expect(e.confidence).toBe('baja')
    expect(e.notes.join(' ')).toMatch(/No se puede hacer una evaluación completa/)
  })
  it('sin aminoácidos ni energía pero con lo esencial: se evalúa y se avisa de lo que falta', () => {
    const e = evaluateFeed(base({ composition: comp({ protein: 17, calcium: 3.8, phosphorus: 0.6, fiber: 4, sodium: 0.17, fat: 4 }) }))
    expect(e.category).toBe('optimo')
    expect(e.coverage).toBeCloseTo(69 / 95, 6) // sin energía (10) ni lisina/metionina (8+8)
    expect(e.confidence).toBe('media')
    expect(e.notes.join(' ')).toMatch(/lisina/)
  })
  it('puntuación ponderada: proteína algo baja baja la nota proporcionalmente', () => {
    const e = evaluateFeed(base({ composition: { ...goodLayer, protein: d(15) } })) // adecuación 60 con peso 20 de 95
    expect(e.score).toBeCloseTo(100 - (40 * 20) / 95, 1) // 91,6
    expect(e.category).toBe('optimo')
  })
  it('varios desajustes moderados → ACEPTABLE', () => {
    // proteína 14 % (adecuación 20) y calcio 3,0 % (adecuación 50), peso 20 cada una de 95
    const e = evaluateFeed(base({ composition: { ...goodLayer, protein: d(14), calcium: d(3) } }))
    expect(e.score).toBeCloseTo(100 - (80 * 20 + 50 * 20) / 95, 1) // 72,6
    expect(e.category).toBe('aceptable')
  })
  it('los datos inferidos cuentan pero bajan la confianza; los desconocidos no cuentan', () => {
    const c = { ...goodLayer, lysine: { value: 0.85, origin: 'inferido' as const }, methionine: { value: 0.4, origin: 'desconocido' as const } }
    const e = evaluateFeed(base({ composition: c }))
    expect(e.confidence).toBe('media')
    expect(e.nutrients.find((n) => n.key === 'lysine')?.origin).toBe('inferido')
    expect(e.nutrients.find((n) => n.key === 'methionine')?.verdict).toBe('sin_dato')
  })
})

describe('ingredientes y aditivos', () => {
  it('coccidiostato en pienso de puesta es crítico; en recría no', () => {
    const lay = evaluateFeed(base({ additives: ['Salinomicina sódica 60 mg/kg'] }))
    expect(lay.category).toBe('no_recomendado')
    expect(lay.attention[0]?.severity).toBe('critico')
    const rear = evaluateFeed(base({ stage: 'recria', composition: comp({ protein: 16, calcium: 1, phosphorus: 0.6 }), additives: ['Salinomicina'] }))
    expect(rear.attention).toEqual([])
  })
  it('ingredientes a vigilar restan poco y no dependen de su posición', () => {
    const a = evaluateFeed(base({ ingredients: [{ name: 'Colza', inclusionPct: 5, origin: 'declarado' }, { name: 'Maíz', inclusionPct: 50, origin: 'declarado' }] }))
    const b = evaluateFeed(base({ ingredients: [{ name: 'Maíz', inclusionPct: 50, origin: 'declarado' }, { name: 'Colza', inclusionPct: 5, origin: 'declarado' }] }))
    expect(a.score).toBe(97)
    expect(b.score).toBe(a.score)
    expect(a.category).toBe('optimo')
    expect(a.attention[0]?.severity).toBe('atencion')
  })
  it('urea es crítica', () => {
    expect(evaluateFeed(base({ ingredients: [{ name: 'Urea', inclusionPct: 1, origin: 'declarado' }] })).category).toBe('no_recomendado')
  })
  it('avisa si los porcentajes suman más de 100 y si no hay porcentajes', () => {
    const over = evaluateFeed(base({ ingredients: [{ name: 'Maíz', inclusionPct: 70, origin: 'declarado' }, { name: 'Soja', inclusionPct: 40, origin: 'declarado' }] }))
    expect(over.notes.join(' ')).toMatch(/suman 110/)
    const none = evaluateFeed(base({ ingredients: [{ name: 'Maíz', inclusionPct: null, origin: 'desconocido' }] }))
    expect(none.notes.join(' ')).toMatch(/no declara porcentajes/)
  })
  it('no se recomiendan suplementos sin revisar la ración completa', () => {
    const e = evaluateFeed(base({ composition: { ...goodLayer, calcium: d(3.0) } }))
    expect(e.recommendations[0]).toMatch(/ración completa/)
    expect(e.recommendations.join(' ')).not.toMatch(/añade (carbonato|conchilla)/i)
  })
})
