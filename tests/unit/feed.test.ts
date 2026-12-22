import { describe, expect, it } from 'vitest'
import {
  costPerEgg, daysRemaining, dailyFeedKg, depletionForecast, feedAlerts, feedProjection, fifoRemaining,
  intakeStatus, recommendedIntake, recommendedPurchaseKg, stockBreakdown, stockKg, weightedPricePerKg,
  type Movement,
} from '@/domain/feed'

describe('consumo (casos obligatorios)', () => {
  it('10 gallinas × 120 g = 1,2 kg/día', () => {
    expect(dailyFeedKg(10, 120)).toBeCloseTo(1.2, 10)
  })
  it('proyecciones semanal, mensual y anual', () => {
    const p = feedProjection(10, 120)
    expect(p.weekly).toBeCloseTo(8.4, 10)
    expect(p.monthly).toBeCloseTo(1.2 * (365 / 12), 8)
    expect(p.annual).toBeCloseTo(438, 8)
  })
  it('modificar el consumo o el nº de gallinas recalcula', () => {
    expect(dailyFeedKg(10, 150)).toBeCloseTo(1.5, 10)
    expect(dailyFeedKg(12, 120)).toBeCloseTo(1.44, 10)
  })
})

describe('existencias y agotamiento', () => {
  const buy50: Movement[] = [{ feedTypeId: 'a', type: 'compra', kg: 50, date: '2026-12-01' }]
  it('compra de 50 kg con 1,2 kg/día → 41,67 días', () => {
    expect(daysRemaining(stockKg(buy50), 1.2)).toBeCloseTo(41.6667, 3)
  })
  it('al subir el consumo a 1,5 kg/día → 33,33 días', () => {
    expect(daysRemaining(50, 1.5)).toBeCloseTo(33.3333, 3)
  })
  it('sin consumo previsto no hay predicción', () => {
    expect(daysRemaining(50, 0)).toBeNull()
  })
  it('el stock suma compras, consumos, ajustes y pérdidas por separado', () => {
    const m: Movement[] = [
      ...buy50,
      { feedTypeId: 'a', type: 'consumo', kg: -1.2, date: '2026-12-02' },
      { feedTypeId: 'a', type: 'consumo', kg: -1.2, date: '2026-12-03' },
      { feedTypeId: 'a', type: 'perdida', kg: -2, date: '2026-12-03' },
      { feedTypeId: 'a', type: 'ajuste', kg: 0.5, date: '2026-12-04' },
      { feedTypeId: 'b', type: 'compra', kg: 25, date: '2026-12-04' },
    ]
    expect(stockKg(m, 'a')).toBeCloseTo(50 - 2.4 - 2 + 0.5, 10)
    expect(stockKg(m)).toBeCloseTo(50 - 2.4 - 2 + 0.5 + 25, 10)
    const b = stockBreakdown(m, 'a')
    expect(b).toEqual({ compra: 50, consumo: -2.4, ajuste: 0.5, perdida: -2 })
  })
  it('fechas: agotamiento, compra y cantidad recomendada', () => {
    // 50 kg a 1,2 kg/día → 41,67 días → último día completo: hoy + 41
    const f = depletionForecast(50, 1.2, '2026-12-19', 7, 2)!
    expect(f.depletionDate).toBe('2027-01-29')
    expect(f.buyDate).toBe('2027-01-20') // 41 − 7 − 2 = 32 días desde hoy
    expect(f.buyOverdue).toBe(false)
    expect(recommendedPurchaseKg(50, 1.2, 30)).toBe(0)
    expect(recommendedPurchaseKg(10, 1.2, 30)).toBeCloseTo(26, 10)
  })
  it('si el pedido ya debería haberse hecho, la fecha es hoy', () => {
    const f = depletionForecast(6, 1.2, '2026-12-19', 7, 2)! // 5 días
    expect(f.buyOverdue).toBe(true)
    expect(f.buyDate).toBe('2026-12-19')
  })
})

describe('alertas', () => {
  const base = { dailyKg: 1.2, today: '2026-12-19', marginDays: 7, deliveryDays: 2, lots: [] }
  it('sin alertas con existencias suficientes', () => {
    expect(feedAlerts({ ...base, stockKg: 50 })).toEqual([])
  })
  it('existencias bajas y compra recomendada', () => {
    const codes = feedAlerts({ ...base, stockKg: 8 }).map((a) => a.code) // 6,67 días
    expect(codes).toContain('existencias_bajas')
    expect(codes).toContain('compra_recomendada')
  })
  it('agotamiento inminente es crítico', () => {
    const a = feedAlerts({ ...base, stockKg: 2 }) // 1,67 días ≤ entrega
    expect(a[0]?.code).toBe('proximo_agotamiento')
    expect(a[0]?.severity).toBe('critica')
  })
  it('agotado y stock negativo', () => {
    expect(feedAlerts({ ...base, stockKg: 0 }).map((a) => a.code)).toContain('agotado')
    expect(feedAlerts({ ...base, stockKg: -3 }).map((a) => a.code)).toEqual(expect.arrayContaining(['stock_negativo', 'agotado']))
  })
  it('caducidad usando FIFO: solo cuenta lo que queda en almacén', () => {
    const lots = fifoRemaining([
      { id: '1', date: '2026-10-01', quantityKg: 25, expiryDate: '2026-12-10' }, // se consumió entero
      { id: '2', date: '2026-11-01', quantityKg: 25, expiryDate: '2026-12-30' },
      { id: '3', date: '2026-12-01', quantityKg: 25, expiryDate: '2026-12-01' }, // caducado y sin consumir
    ], 30)
    expect(lots.map((l) => l.remainingKg)).toEqual([0, 20, 25])
    const codes = feedAlerts({ ...base, stockKg: 45, lots }).map((a) => a.code)
    expect(codes).toContain('caduca_pronto')
    expect(codes).toContain('caducado')
    expect(feedAlerts({ ...base, stockKg: 45, lots: [lots[0]!] })).toEqual([]) // lote agotado no alerta
  })
})

describe('ingesta recomendada', () => {
  it('es editable pero ofrece rangos por tipo y edad', () => {
    expect(recommendedIntake('ponedoras', 40).typical).toBe(115)
    expect(recommendedIntake('pollitas', 0).typical).toBeCloseTo(10, 10)
    expect(recommendedIntake('pollitas', 8).typical).toBeCloseTo(50, 10)
    expect(recommendedIntake('recria', 18).typical).toBeCloseTo(100, 10)
  })
  it('clasifica según el rango', () => {
    const r = recommendedIntake('ponedoras', 40)
    expect(intakeStatus(95, r)).toBe('bajo')
    expect(intakeStatus(120, r)).toBe('normal')
    expect(intakeStatus(140, r)).toBe('alto')
  })
})

describe('costes', () => {
  it('precio medio ponderado', () => {
    expect(weightedPricePerKg([{ quantityKg: 50, totalPrice: 40 }, { quantityKg: 25, totalPrice: 25 }])).toBeCloseTo(65 / 75, 10)
    expect(weightedPricePerKg([])).toBeNull()
  })
  it('coste por huevo solo en días con consumo y huevos registrados', () => {
    const r = costPerEgg(
      { '2026-12-01': 1.2, '2026-12-02': 1.2, '2026-12-05': 1.2 },
      { '2026-12-01': 8, '2026-12-02': 7, '2026-12-03': 9 },
      0.8,
    )!
    expect(r.days).toBe(2)
    expect(r.kg).toBeCloseTo(2.4, 10)
    expect(r.eggs).toBe(15)
    expect(r.costPerEgg).toBeCloseTo((2.4 * 0.8) / 15, 10)
  })
  it('sin solape o sin precio → null', () => {
    expect(costPerEgg({ a: 1 }, { b: 1 }, 0.8)).toBeNull()
    expect(costPerEgg({ a: 1 }, { a: 5 }, null)).toBeNull()
  })
})

import { monthlySpend, stockHistory } from '@/domain/feed'

describe('costes y existencias (gráficas)', () => {
  it('gasto mensual: incluye meses a cero y cruza el cambio de año', () => {
    const r = monthlySpend([{ date: '2026-12-05', total: 40.5 }, { date: '2026-12-20', total: 10.25 }, { date: '2026-10-01', total: 30 }], 4, '2027-01-10')
    expect(r).toEqual([{ month: '2026-10', total: 30 }, { month: '2026-11', total: 0 }, { month: '2026-12', total: 50.75 }, { month: '2027-01', total: 0 }])
  })
  it('existencias diarias: saldo inicial previo + movimientos del día', () => {
    const r = stockHistory([{ date: '2026-12-01', kg: 50 }, { date: '2026-12-11', kg: -1.2 }, { date: '2026-12-11', kg: -0.8 }, { date: '2026-12-12', kg: 25 }], '2026-12-10', '2026-12-13')
    expect(r).toEqual([{ date: '2026-12-10', kg: 50 }, { date: '2026-12-11', kg: 48 }, { date: '2026-12-12', kg: 73 }, { date: '2026-12-13', kg: 73 }])
  })
})
