import { describe, expect, it } from 'vitest'
import {
  actualStats, ageRate, dailyEggs, daylightHours, daysWithoutRecord, estimateLayingRate,
  henCountAt, layingHens, lightFactor, project, scenarios, temperatureFactor, usableEggs,
} from '@/domain/eggs'

describe('producción prevista (casos obligatorios)', () => {
  it('5 gallinas al 80 % → 4 huevos/día', () => {
    expect(dailyEggs(5, 0.8)).toBeCloseTo(4, 10)
  })
  it('10 gallinas al 90 % → 9 huevos/día, 63/semana, 3285/año', () => {
    const p = project(10, 0.9)
    expect(p.daily).toBeCloseTo(9, 10)
    expect(p.weekly).toBeCloseTo(63, 10)
    expect(p.annual).toBeCloseTo(3285, 6)
    expect(p.monthly).toBeCloseTo(9 * (365 / 12), 6)
  })
  it('cambiar el número de gallinas actualiza la proyección', () => {
    expect(project(10, 0.8).daily).toBeCloseTo(8, 10)
    expect(project(12, 0.8).daily).toBeCloseTo(9.6, 10)
    expect(project(7, 0.8).daily).toBeCloseTo(5.6, 10)
  })
  it('las improductivas no cuentan como ponedoras', () => {
    expect(layingHens(10, 2)).toBe(8)
    expect(layingHens(3, 5)).toBe(0)
  })
})

describe('tasa de puesta', () => {
  it('no hay puesta antes de la semana de inicio', () => {
    expect(ageRate('hibrida_comercial', 10)).toBe(0)
  })
  it('alcanza el pico y luego declina', () => {
    expect(ageRate('hibrida_comercial', 30)).toBeCloseTo(0.93, 10)
    expect(ageRate('hibrida_comercial', 80)).toBeCloseTo(0.93 - 50 * 0.0035, 10)
    expect(ageRate('hibrida_comercial', 80)).toBeLessThan(ageRate('hibrida_comercial', 40))
  })
  it('no existe tasa universal: depende de la estirpe', () => {
    expect(ageRate('pesada', 40)).toBeLessThan(ageRate('hibrida_comercial', 40))
  })
  it('la tasa manual sustituye al modelo', () => {
    const r = estimateLayingRate({
      breedProfile: 'hibrida_comercial', ageWeeks: 30, date: new Date('2026-06-21'), latitude: 40, manualRate: 0.7,
    })
    expect(r.isManual).toBe(true)
    expect(r.rate).toBeCloseTo(0.7, 10)
  })
  it('combina edad, luz, temperatura y estado', () => {
    const r = estimateLayingRate({
      breedProfile: 'hibrida_comercial', ageWeeks: 30, date: new Date('2026-06-21'), latitude: 40,
      temperatureC: 20, conditionFactor: 0.9,
    })
    expect(r.rate).toBeCloseTo(0.93 * 1 * 1 * 0.9, 6) // verano: ≥14 h de luz, 20 °C óptimo
  })
  it('en invierno la luz reduce la tasa', () => {
    const winter = estimateLayingRate({ breedProfile: 'hibrida_comercial', ageWeeks: 30, date: new Date('2026-12-21'), latitude: 40.4 })
    const summer = estimateLayingRate({ breedProfile: 'hibrida_comercial', ageWeeks: 30, date: new Date('2026-06-21'), latitude: 40.4 })
    expect(winter.rate).toBeLessThan(summer.rate)
  })
})

describe('factores ambientales', () => {
  it('horas de luz a 40,4° N', () => {
    expect(daylightHours(new Date('2026-12-21'), 40.4)).toBeGreaterThan(8.8)
    expect(daylightHours(new Date('2026-12-21'), 40.4)).toBeLessThan(9.6)
    expect(daylightHours(new Date('2026-06-21'), 40.4)).toBeGreaterThan(14.5)
  })
  it('factor de luz acotado', () => {
    expect(lightFactor(9)).toBe(0.7)
    expect(lightFactor(12)).toBeCloseTo(0.85, 10)
    expect(lightFactor(16)).toBe(1)
  })
  it('factor de temperatura', () => {
    expect(temperatureFactor(null)).toBe(1)
    expect(temperatureFactor(20)).toBe(1)
    expect(temperatureFactor(0)).toBeCloseTo(0.9, 10)
    expect(temperatureFactor(-20)).toBe(0.8)
    expect(temperatureFactor(32)).toBeCloseTo(0.9, 10)
    expect(temperatureFactor(50)).toBe(0.7)
  })
})

describe('escenarios', () => {
  it('conservador < esperado < optimista, y la tasa nunca supera 1', () => {
    const s = scenarios(10, 0.9)
    expect(s.conservador.daily).toBeCloseTo(8.1, 10)
    expect(s.esperado.daily).toBeCloseTo(9, 10)
    expect(s.optimista.rate).toBeLessThanOrEqual(1)
    expect(s.optimista.daily).toBeCloseTo(9.45, 10)
    expect(scenarios(10, 0.99).optimista.rate).toBe(1)
  })
})

describe('registro real', () => {
  const records = [
    { date: '2026-12-01', collected: 8, broken: 1, defective: 0 },
    { date: '2026-12-02', collected: 0, broken: 0, defective: 0 }, // producción cero, no "sin registro"
    { date: '2026-12-04', collected: 9, broken: 0, defective: 1 },
  ]
  it('huevos aprovechables', () => {
    expect(usableEggs(records[0]!)).toBe(7)
    expect(usableEggs(records[2]!)).toBe(8)
  })
  it('distingue días sin registro de días con cero', () => {
    expect(daysWithoutRecord(records, '2026-12-01', '2026-12-05')).toEqual(['2026-12-03', '2026-12-05'])
  })
  it('tasa real solo sobre días con registro', () => {
    const s = actualStats(records, () => 10, () => 0.8)
    expect(s.recordedDays).toBe(3)
    expect(s.totalCollected).toBe(17)
    expect(s.totalUsable).toBe(15)
    expect(s.realRate).toBeCloseTo(17 / 30, 10)
    expect(s.expectedOnRecordedDays).toBeCloseTo(24, 10)
    expect(s.difference).toBeCloseTo(-7, 10)
  })
  it('sin registros no hay tasa real', () => {
    expect(actualStats([], () => 10, () => 0.8).realRate).toBeNull()
  })
  it('número de gallinas por fecha según el historial', () => {
    const h = [{ date: '2026-11-01', countAfter: 10 }, { date: '2026-12-03', countAfter: 12 }]
    expect(henCountAt(h, '2026-10-01', 8)).toBe(8)
    expect(henCountAt(h, '2026-12-02', 8)).toBe(10)
    expect(henCountAt(h, '2026-12-03', 8)).toBe(12)
  })
})

import { buildDailySeries, expectedForDay, flockHensAt, flockRateAt, summarize, type FlockInput } from '@/domain/eggs'

describe('series por día', () => {
  const flock: FlockInput = {
    id: 'a', status: 'produccion', breedProfile: 'hibrida_comercial', henCount: 10, unproductiveCount: 0,
    conditionFactor: 1, birthDate: null, manualRate: 0.8,
    history: [{ date: '2026-12-01', countAfter: 10 }, { date: '2026-12-03', countAfter: 5 }],
  }
  it('la tasa manual prevalece y previsto = gallinas × tasa', () => {
    expect(flockRateAt(flock, '2026-12-01', 40)).toBe(0.8)
    expect(expectedForDay([flock], '2026-12-01', 40)).toBeCloseTo(8, 10)
    expect(expectedForDay([flock], '2026-12-03', 40)).toBeCloseTo(4, 10)
  })
  it('sin fecha de nacimiento ni tasa manual → datos insuficientes (null), no cero', () => {
    expect(expectedForDay([{ ...flock, manualRate: null }], '2026-12-01', 40)).toBeNull()
  })
  it('lote en descanso no produce', () => {
    expect(expectedForDay([{ ...flock, status: 'descanso' }], '2026-12-01', 40)).toBe(0)
  })
  it('antes del historial se usa el número inicial', () => {
    expect(flockHensAt(flock, '2026-11-20')).toBe(10)
  })
  it('días sin registro quedan como null y no cuentan en el resumen', () => {
    const pts = buildDailySeries([flock], [
      { groupId: 'a', date: '2026-12-01', collected: 8, broken: 0, defective: 0 },
      { groupId: 'a', date: '2026-12-03', collected: 0, broken: 0, defective: 0 },
    ], '2026-12-01', '2026-12-04', 40)
    expect(pts.map((p) => p.collected)).toEqual([8, null, 0, null])
    const s = summarize(pts)
    expect(s.recordedDays).toBe(2)
    expect(s.missingDays).toBe(2)
    expect(s.collected).toBe(8)
    expect(s.expected).toBeCloseTo(8 + 4, 10)
    expect(s.difference).toBeCloseTo(8 - 12, 10)
    expect(s.realRate).toBeCloseTo(8 / 15, 10)
  })
})
