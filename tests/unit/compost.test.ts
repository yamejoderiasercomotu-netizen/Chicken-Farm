import { describe, expect, it } from 'vitest'
import {
  assessReadiness, carbonMaterialNeeded, cnRatio, cnStatus, litterState, litterTimeline, manureEstimate, mixBalance,
  nitrogenMaterialNeeded, portionBalance, predictStrawAddition, recommendation, validateMaterial, type Condition, type Material,
} from '@/domain/compost'

const straw: Material = { dryMatterPct: 88, carbonPctDM: 45, nitrogenPctDM: 0.6 }
const manureDry: Material = { dryMatterPct: 100, carbonPctDM: 38, nitrogenPctDM: 5 }
const manureFresh: Material = { dryMatterPct: 25, carbonPctDM: 38, nitrogenPctDM: 5 }

describe('balance de masas sobre materia seca', () => {
  it('materia seca, carbono y nitrógeno de cada aporte', () => {
    const b = portionBalance({ wetKg: 10, material: straw })
    expect(b.dmKg).toBeCloseTo(8.8, 10)
    expect(b.waterKg).toBeCloseTo(1.2, 10)
    expect(b.carbonKg).toBeCloseTo(3.96, 10)
    expect(b.nitrogenKg).toBeCloseTo(0.0528, 10)
  })
  it('10 kg de paja + 5 kg MS de deyecciones: C = 5,86 kg, N = 0,3028 kg, C/N ≈ 19,35', () => {
    const mix = mixBalance([{ wetKg: 10, material: straw }, { wetKg: 5, material: manureDry }])
    expect(mix.carbonKg).toBeCloseTo(5.86, 10)
    expect(mix.nitrogenKg).toBeCloseTo(0.3028, 10)
    expect(mix.cn).toBeCloseTo(19.3527, 3)
  })
  it('distinto % de materia seca: 20 kg húmedos al 25 % equivalen a 5 kg de MS', () => {
    const a = mixBalance([{ wetKg: 10, material: straw }, { wetKg: 20, material: manureFresh }])
    const b = mixBalance([{ wetKg: 10, material: straw }, { wetKg: 5, material: manureDry }])
    expect(a.cn).toBeCloseTo(b.cn!, 10)
    expect(a.moisturePct).toBeCloseTo(((1.2 + 15) / 30) * 100, 8)
  })
  it('es un balance de masas, no un promedio de relaciones C/N', () => {
    const naive = (45 / 0.6 + 38 / 5) / 2 // 41,3
    expect(mixBalance([{ wetKg: 10, material: straw }, { wetKg: 5, material: manureDry }]).cn).not.toBeCloseTo(naive, 0)
  })
  it('sin nitrógeno no hay relación', () => {
    expect(cnRatio(5, 0)).toBeNull()
    expect(mixBalance([]).cn).toBeNull()
  })
  it('valida materiales', () => {
    expect(validateMaterial(straw)).toBeNull()
    expect(validateMaterial({ ...straw, dryMatterPct: 0 })).toMatch(/materia seca/)
    expect(validateMaterial({ ...straw, nitrogenPctDM: 0 })).toMatch(/nitrógeno/)
  })
})

describe('estado respecto al objetivo', () => {
  const r = { min: 25, max: 30 }
  it('cuatro estados', () => {
    expect(cnStatus(19, r)).toBe('exceso_nitrogeno')
    expect(cnStatus(27, r)).toBe('equilibrado')
    expect(cnStatus(25, r)).toBe('equilibrado')
    expect(cnStatus(30, r)).toBe('equilibrado')
    expect(cnStatus(40, r)).toBe('exceso_carbono')
    expect(cnStatus(null, r)).toBe('datos_insuficientes')
  })
})

describe('material necesario para alcanzar el objetivo', () => {
  const state = { carbonKg: 5.86, nitrogenKg: 0.3028 }
  it('paja para llegar a C/N 28: ≈ 9,285 kg MS ≈ 10,55 kg húmedos, y al añadirla se obtiene 28', () => {
    const n = carbonMaterialNeeded(state, 28, straw)
    expect(n.ok).toBe(true)
    if (!n.ok) return
    expect(n.dmKg).toBeCloseTo(9.2851, 3)
    expect(n.wetKg).toBeCloseTo(10.551, 2)
    const after = (state.carbonKg + n.dmKg * 0.45) / (state.nitrogenKg + n.dmKg * 0.006)
    expect(after).toBeCloseTo(28, 8)
  })
  it('si ya está por encima del objetivo no hace falta paja', () => {
    expect(carbonMaterialNeeded({ carbonKg: 39.6, nitrogenKg: 0.528 }, 28, straw)).toEqual({ ok: true, dmKg: 0, wetKg: 0 })
  })
  it('un material con C/N menor que el objetivo no sirve para subirlo', () => {
    const n = carbonMaterialNeeded(state, 28, { dryMatterPct: 90, carbonPctDM: 40, nitrogenPctDM: 2 })
    expect(n.ok).toBe(false)
  })
  it('con exceso de carbono: deyecciones necesarias para bajar a 28 (≈ 24,33 kg MS)', () => {
    const s = { carbonKg: 39.6, nitrogenKg: 0.528 } // 100 kg de paja
    const n = nitrogenMaterialNeeded(s, 28, manureDry)
    expect(n.ok).toBe(true)
    if (!n.ok) return
    expect(n.dmKg).toBeCloseTo(24.3294, 3)
    expect((s.carbonKg + n.dmKg * 0.38) / (s.nitrogenKg + n.dmKg * 0.05)).toBeCloseTo(28, 8)
    expect(nitrogenMaterialNeeded(s, 28, straw).ok).toBe(false)
  })
})

describe('deyecciones (estimación con intervalo)', () => {
  const input = { birdType: 'ponedoras' as const, henDays: 300, gramsPerHenDay: 115, crudeProteinPct: 17, eggsPerHenDay: 0.8 }
  const e = manureEstimate(input)
  it('valores centrales verificados a mano', () => {
    expect(e.dmKg.central).toBeCloseTo(9.7152, 3) // 115·0,88·0,32 = 32,384 g/ave/día × 300
    expect(e.carbonKg.central).toBeCloseTo(3.206, 3) // × 0,33
    // N: 115·0,17/6,25 = 3,128 g − 0,8·1,2 = 0,96 → 2,168 g; ×0,7 (30 % se pierde) × 300 d
    expect(e.nitrogenKg.central).toBeCloseTo(0.45528, 4)
    expect(e.cn!.central).toBeCloseTo(7.04, 1)
    expect(e.freshKg.central).toBeCloseTo(38.86, 1) // MS 25 %
  })
  it('devuelve intervalos ordenados y declara la incertidumbre', () => {
    for (const k of ['dmKg', 'carbonKg', 'nitrogenKg', 'moistureKg', 'freshKg'] as const) {
      expect(e[k].min).toBeLessThanOrEqual(e[k].central)
      expect(e[k].central).toBeLessThanOrEqual(e[k].max)
    }
    expect(e.cn!.min).toBeLessThan(e.cn!.max)
    expect(e.uncertainty).toBe('alta')
  })
  it('las deyecciones no son nitrógeno puro: su N es solo ~5 % de la MS', () => {
    expect(e.nitrogenKg.central / e.dmKg.central).toBeLessThan(0.06)
  })
  it('sin la proteína del pienso se supone un rango y se avisa', () => {
    const u = manureEstimate({ ...input, crudeProteinPct: null })
    expect(u.assumptions.join(' ')).toMatch(/Proteína del pienso desconocida/)
    expect(u.nitrogenKg.max - u.nitrogenKg.min).toBeGreaterThan(e.nitrogenKg.max - e.nitrogenKg.min)
  })
  it('más gallinas-día, proporcionalmente más; la recría retiene N', () => {
    expect(manureEstimate({ ...input, henDays: 600 }).dmKg.central).toBeCloseTo(2 * e.dmKg.central, 8)
    const rear = manureEstimate({ ...input, birdType: 'recria', eggsPerHenDay: 0 })
    expect(rear.nitrogenKg.central).toBeGreaterThan(0)
  })
})

describe('estado de la cama y recomendación', () => {
  const range = { min: 25, max: 30 }
  const manure = manureEstimate({ birdType: 'ponedoras', henDays: 300, gramsPerHenDay: 115, crudeProteinPct: 17, eggsPerHenDay: 0.8 })
  it('suma cama determinista + deyecciones estimadas y declara ambigüedad del intervalo', () => {
    const st = litterState([{ date: '2026-12-01', wetKg: 30, material: straw }], manure, range)
    expect(st.additions.carbonKg).toBeCloseTo(11.88, 8)
    expect(st.carbonKg.central).toBeCloseTo(11.88 + manure.carbonKg.central, 8)
    expect(st.cn!.min).toBeLessThan(st.cn!.central)
    expect(st.cn!.central).toBeLessThan(st.cn!.max)
  })
  it('sin aportes ni deyecciones → datos insuficientes', () => {
    expect(litterState([], null, range).status).toBe('datos_insuficientes')
  })
  it('recomienda paja cuando falta carbono', () => {
    const st = litterState([{ date: '2026-12-01', wetKg: 10, material: straw }], null, range)
    const r = recommendation({ ...st, cn: { min: 19.35, central: 19.35, max: 19.35 }, carbonKg: { min: 5.86, central: 5.86, max: 5.86 }, nitrogenKg: { min: 0.3028, central: 0.3028, max: 0.3028 } }, 28, straw, manureDry)
    expect(r.kind).toBe('anadir_carbono')
    expect(r.needed && r.needed.ok && r.needed.wetKg).toBeCloseTo(10.551, 2)
  })
})

describe('evolución y predicción', () => {
  it('línea temporal acumulada', () => {
    const tl = litterTimeline(
      [{ date: '2026-12-01', wetKg: 10, material: straw }],
      [{ date: '2026-12-01', manureDmKg: 1, manureCarbonKg: 0.3, manureNitrogenKg: 0.05 }, { date: '2026-12-02', manureDmKg: 1, manureCarbonKg: 0.3, manureNitrogenKg: 0.05 }],
      '2026-12-01', '2026-12-03',
    )
    expect(tl).toHaveLength(3)
    expect(tl[0]!.carbonKg).toBeCloseTo(3.96 + 0.3, 10)
    expect(tl[2]!.carbonKg).toBeCloseTo(3.96 + 0.6, 10)
    expect(tl[2]!.nitrogenKg).toBeCloseTo(0.0528 + 0.1, 10)
    expect(tl[2]!.strawCarbonKg).toBeCloseTo(3.96, 10)
  })
  const range = { min: 25, max: 30 }
  it('predice cuándo bajará del mínimo y cuánta paja añadir entonces', () => {
    const p = predictStrawAddition({
      state: { carbonKg: 39.6, nitrogenKg: 0.528 }, dailyManure: { carbonKg: 1, nitrogenKg: 0.15 },
      range, target: 27.5, straw, today: '2026-12-20',
    })
    expect(p.kind).toBe('futuro')
    if (p.kind !== 'futuro') return
    expect(p.daysUntil).toBe(10) // t = (39,6 − 25·0,528) / 2,75 = 9,6 → 10 días
    expect(p.date).toBe('2026-12-30')
    // A los 10 días: C = 49,6; N = 2,028 → paja para llegar a 27,5: (27,5·2,028 − 49,6) / (0,45 − 27,5·0,006) / 0,88 ≈ 24,6 kg
    expect(p.wetKg).toBeCloseTo(24.6, 1)
  })
  it('si ya está por debajo del mínimo: añadir ahora', () => {
    const p = predictStrawAddition({
      state: { carbonKg: 5.86, nitrogenKg: 0.3028 }, dailyManure: { carbonKg: 1, nitrogenKg: 0.15 },
      range, target: 28, straw, today: '2026-12-20',
    })
    expect(p.kind).toBe('ahora')
    if (p.kind === 'ahora') expect(p.wetKg).toBeCloseTo(10.551, 2)
  })
  it('si las deyecciones no bajan la relación del mínimo, no hace falta', () => {
    const p = predictStrawAddition({
      state: { carbonKg: 39.6, nitrogenKg: 0.528 }, dailyManure: { carbonKg: 4, nitrogenKg: 0.1 },
      range, target: 27.5, straw, today: '2026-12-20',
    })
    expect(p.kind).toBe('no_necesaria')
  })
  it('sin aportes o sin material carbonoso, no se inventa nada', () => {
    expect(predictStrawAddition({ state: { carbonKg: 0, nitrogenKg: 0 }, dailyManure: { carbonKg: 1, nitrogenKg: 0.1 }, range, target: 27.5, straw, today: '2026-12-20' }).kind).toBe('sin_datos')
    expect(predictStrawAddition({ state: { carbonKg: 5, nitrogenKg: 0.1 }, dailyManure: { carbonKg: 1, nitrogenKg: 0.1 }, range, target: 27.5, straw: null, today: '2026-12-20' }).kind).toBe('sin_datos')
  })
})

describe('preparación para compostar (no basta el C/N)', () => {
  const good: Condition = { measuredOn: '2026-12-18', moisturePct: 55, temperatureC: 30, odor: 'tierra', compaction: 'normal', wetZones: false, decomposition: 'inicial', hygiene: 'buena' }
  const base = { daysAccumulated: 90, minDays: 60, cnStatus: 'equilibrado' as const, condition: good, today: '2026-12-20' }
  it('todo correcto → lista', () => {
    expect(assessReadiness(base).readiness).toBe('listo')
  })
  it('C/N equilibrado pero olor a amoniaco fuerte → todavía no', () => {
    const r = assessReadiness({ ...base, condition: { ...good, odor: 'amoniaco_fuerte' } })
    expect(r.readiness).toBe('no_listo')
    expect(r.criteria.find((c) => c.key === 'olor')?.level).toBe('mal')
  })
  it('humedad excesiva o higiene mala impiden darla por lista', () => {
    expect(assessReadiness({ ...base, condition: { ...good, moisturePct: 80 } }).readiness).toBe('no_listo')
    expect(assessReadiness({ ...base, condition: { ...good, hygiene: 'mala' } }).readiness).toBe('no_listo')
  })
  it('poco tiempo o C/N fuera de objetivo → no lista aunque lo demás esté bien', () => {
    expect(assessReadiness({ ...base, daysAccumulated: 20 }).readiness).toBe('no_listo')
    expect(assessReadiness({ ...base, cnStatus: 'exceso_nitrogeno' }).readiness).toBe('no_listo')
  })
  it('aspectos mejorables (compactada) → casi lista', () => {
    expect(assessReadiness({ ...base, condition: { ...good, compaction: 'compactada' } }).readiness).toBe('casi')
  })
  it('sin mediciones, o con mediciones desfasadas → datos insuficientes', () => {
    expect(assessReadiness({ ...base, condition: null }).readiness).toBe('datos_insuficientes')
    expect(assessReadiness({ ...base, condition: { ...good, measuredOn: '2026-11-01' } }).readiness).toBe('datos_insuficientes')
  })
  it('recuerda que el C/N adecuado no garantiza el compostaje', () => {
    expect(assessReadiness(base).note).toMatch(/no garantiza/)
  })
})
