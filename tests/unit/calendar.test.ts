import { describe, expect, it } from 'vitest'
import { dueAlerts, generateEvents, isOverdue, isPlanEmpty, nextActions, isUnderperforming, mondayOf, planSync, type CalendarInputs, type ExistingEvent, type UpcomingEvent } from '@/domain/calendar'

const today = '2026-12-20'
const empty: CalendarInputs = { today, feed: [], litter: [], compost: [], production: { hasFlocks: false, eggsRecordedToday: true, underperforming: [] } }
const feedItem = {
  typeId: 't1', typeName: 'Puesta', dailyKg: 1.2, stockKg: 50, marginDays: 7,
  forecast: { days: 41.67, depletionDate: '2027-01-30', buyDate: '2027-01-21', buyOverdue: false }, recommendedKg: 0,
  lastPurchaseDate: '2026-12-01', lots: [{ id: 'p1', expiryDate: '2027-06-01', remainingKg: 50 }],
}
const litterItem = {
  groupId: 'g1', groupName: 'Principal', start: '2026-12-01', lastAdditionDate: '2026-12-01', reviewDate: '2026-12-31', minDays: 60,
  prediction: { kind: 'futuro' as const, daysUntil: 5, date: '2026-12-25', wetKg: 6.3, note: 'n' }, strawName: 'Paja de cereal',
  lastConditionDate: '2026-12-18', readiness: 'no_listo' as const,
}

describe('eventos de alimentación', () => {
  const ev = generateEvents({ ...empty, feed: [feedItem] })
  it('agotamiento y compra con las fechas previstas', () => {
    expect(ev.find((e) => e.sourceKey === 'feed:depletion:t1:2026-12-01')?.date).toBe('2027-01-30')
    expect(ev.find((e) => e.sourceKey === 'feed:buy:t1:2026-12-01')?.date).toBe('2027-01-21')
  })
  it('sin alertas si hay margen; con caducidad lejana tampoco', () => {
    expect(ev.every((e) => !e.isAlert)).toBe(true)
  })
  it('alerta si queda poco pienso, la compra va retrasada o el lote caduca pronto', () => {
    const e2 = generateEvents({ ...empty, feed: [{ ...feedItem, forecast: { days: 4, depletionDate: '2026-12-24', buyDate: today, buyOverdue: true }, recommendedKg: 36, lots: [{ id: 'p1', expiryDate: '2027-01-05', remainingKg: 10 }] }] })
    expect(e2.filter((e) => e.isAlert).map((e) => e.sourceKey.split(':').slice(0, 2).join(':')).sort()).toEqual(['feed:buy', 'feed:depletion', 'feed:expiry'])
    expect(e2.find((e) => e.sourceKey.startsWith('feed:buy'))?.description).toMatch(/36 kg/)
  })
  it('un lote ya consumido no genera evento de caducidad', () => {
    expect(generateEvents({ ...empty, feed: [{ ...feedItem, lots: [{ id: 'p1', expiryDate: '2026-12-25', remainingKg: 0 }] }] }).some((e) => e.sourceKey.startsWith('feed:expiry'))).toBe(false)
  })
  it('sin consumo previsto no se inventan fechas de agotamiento', () => {
    const e3 = generateEvents({ ...empty, feed: [{ ...feedItem, dailyKg: 0, forecast: null, lots: [] }] })
    expect(e3).toEqual([])
  })
  it('un ciclo nuevo (otra compra) genera claves nuevas', () => {
    const k1 = generateEvents({ ...empty, feed: [feedItem] }).map((e) => e.sourceKey)
    const k2 = generateEvents({ ...empty, feed: [{ ...feedItem, lastPurchaseDate: '2027-01-10' }] }).map((e) => e.sourceKey)
    expect(k1.filter((k) => k2.includes(k)).filter((k) => !k.includes('expiry'))).toEqual([])
  })
})

describe('eventos de cama y compost', () => {
  it('paja futura: incorporación en la fecha y compra con 3 días de antelación', () => {
    const ev = generateEvents({ ...empty, litter: [litterItem] })
    expect(ev.find((e) => e.sourceKey.startsWith('litter:straw:'))?.date).toBe('2026-12-25')
    expect(ev.find((e) => e.sourceKey.startsWith('litter:strawbuy:'))?.date).toBe('2026-12-22')
    expect(ev.find((e) => e.sourceKey.startsWith('litter:straw:'))?.title).toMatch(/≈ 6 kg/)
  })
  it('paja «ahora» es alerta de hoy', () => {
    const ev = generateEvents({ ...empty, litter: [{ ...litterItem, prediction: { kind: 'ahora', wetKg: 10.5, note: 'n' } }] })
    const e = ev.find((x) => x.sourceKey.startsWith('litter:straw:'))!
    expect(e.date).toBe(today)
    expect(e.isAlert).toBe(true)
  })
  it('sin predicción de paja no se crean eventos de paja', () => {
    const ev = generateEvents({ ...empty, litter: [{ ...litterItem, prediction: { kind: 'no_necesaria', note: 'n' } }] })
    expect(ev.some((e) => e.sourceKey.includes('straw'))).toBe(false)
  })
  it('revisión, medición y valoración de retirada con sus fechas', () => {
    const ev = generateEvents({ ...empty, litter: [litterItem] })
    expect(ev.find((e) => e.sourceKey.startsWith('litter:review'))?.date).toBe('2026-12-31')
    expect(ev.find((e) => e.sourceKey.startsWith('litter:conditions'))?.date).toBe('2027-01-01') // 18/12 + 14
    expect(ev.find((e) => e.sourceKey.startsWith('litter:ready'))?.date).toBe('2027-01-30') // 1/12 + 60
  })
  it('sin ninguna medición, se pide medir hoy; medición atrasada pasa a hoy', () => {
    expect(generateEvents({ ...empty, litter: [{ ...litterItem, lastConditionDate: null }] }).find((e) => e.sourceKey.startsWith('litter:conditions'))?.date).toBe(today)
    expect(generateEvents({ ...empty, litter: [{ ...litterItem, lastConditionDate: '2026-11-01' }] }).find((e) => e.sourceKey.startsWith('litter:conditions'))?.date).toBe(today)
  })
  it('cama lista → alerta hoy para valorar la retirada', () => {
    const e = generateEvents({ ...empty, litter: [{ ...litterItem, readiness: 'listo' }] }).find((x) => x.sourceKey.startsWith('litter:ready'))!
    expect(e.isAlert).toBe(true)
    expect(e.date).toBe(today)
  })
  it('compost activo: volteo semanal; temperatura > 65 °C → alerta hoy; terminado no genera', () => {
    const b = { batchId: 'b1', name: 'Dic', status: 'activo' as const, startedOn: '2026-12-10', lastMeasurementDate: '2026-12-15', lastTemperatureC: 55, lastTurnDate: '2026-12-15' }
    expect(generateEvents({ ...empty, compost: [b] })[0]?.date).toBe('2026-12-22')
    const hot = generateEvents({ ...empty, compost: [{ ...b, lastTemperatureC: 70 }] })[0]!
    expect(hot.isAlert).toBe(true)
    expect(hot.date).toBe(today)
    expect(generateEvents({ ...empty, compost: [{ ...b, status: 'terminado' }] })).toEqual([])
    expect(generateEvents({ ...empty, compost: [{ ...b, status: 'maduracion' }] })[0]?.date).toBe('2026-12-29')
  })
})

describe('eventos de producción', () => {
  it('recordatorio de hoy solo si hay lotes y falta el registro', () => {
    expect(generateEvents({ ...empty, production: { hasFlocks: true, eggsRecordedToday: false, underperforming: [] } })[0]?.sourceKey).toBe('prod:eggs:2026-12-20')
    expect(generateEvents({ ...empty, production: { hasFlocks: true, eggsRecordedToday: true, underperforming: [] } })).toEqual([])
    expect(generateEvents({ ...empty, production: { hasFlocks: false, eggsRecordedToday: false, underperforming: [] } })).toEqual([])
  })
  it('detección de baja producción exige datos suficientes', () => {
    expect(isUnderperforming({ recordedDays: 10, collected: 60, expected: 100 })).toBe(true)
    expect(isUnderperforming({ recordedDays: 10, collected: 90, expected: 100 })).toBe(false)
    expect(isUnderperforming({ recordedDays: 3, collected: 1, expected: 100 })).toBe(false)
    expect(isUnderperforming({ recordedDays: 10, collected: 1, expected: null })).toBe(false)
  })
  it('alerta con una semana como ciclo', () => {
    const ev = generateEvents({ ...empty, production: { hasFlocks: true, eggsRecordedToday: true, underperforming: [{ groupId: 'g1', groupName: 'P', weekKey: mondayOf(today), realRate: 0.5, expectedRate: 0.8 }] } })
    expect(ev[0]?.isAlert).toBe(true)
    expect(ev[0]?.sourceKey).toBe('prod:under:g1:2026-12-14')
    expect(ev[0]?.description).toMatch(/50 %.*80 %/)
  })
  it('lunes de la semana', () => {
    expect(mondayOf('2026-12-20')).toBe('2026-12-14') // domingo
    expect(mondayOf('2026-12-14')).toBe('2026-12-14')
  })
})

describe('plan de sincronización', () => {
  const desired = generateEvents({ ...empty, feed: [feedItem] })
  const stored = (d: (typeof desired)[number], over: Partial<ExistingEvent> = {}): ExistingEvent => ({
    id: 'id-' + d.sourceKey, sourceKey: d.sourceKey, origin: 'calculado', status: 'pendiente', title: d.title, description: d.description, category: d.category, eventDate: d.date, isAlert: d.isAlert, ...over,
  })
  it('todo nuevo → se insertan', () => {
    const p = planSync([], desired)
    expect(p.insert).toHaveLength(desired.length)
    expect(p.update).toEqual([])
    expect(p.remove).toEqual([])
  })
  it('sin cambios → plan vacío (no hay bucle de escrituras)', () => {
    expect(isPlanEmpty(planSync(desired.map((d) => stored(d)), desired))).toBe(true)
  })
  it('cambian los datos → el evento pendiente se mueve', () => {
    const moved = desired.map((d) => (d.sourceKey.startsWith('feed:buy') ? { ...d, date: '2027-01-15', isAlert: true } : d))
    const p = planSync(desired.map((d) => stored(d)), moved)
    expect(p.update).toHaveLength(1)
    expect(p.update[0]!.patch).toEqual({ date: '2027-01-15', isAlert: true })
  })
  it('lo completado o pospuesto por el usuario no se toca', () => {
    const buy = desired.find((d) => d.sourceKey.startsWith('feed:buy'))!
    const moved = desired.map((d) => (d === buy ? { ...d, date: '2027-02-15' } : d))
    for (const status of ['completado', 'pospuesto'] as const) {
      const ex = desired.map((d) => stored(d, d === buy ? { status } : {}))
      expect(isPlanEmpty(planSync(ex, moved))).toBe(true)
    }
  })
  it('una predicción que desaparece retira el evento pendiente, no el completado', () => {
    const ex = desired.map((d) => stored(d))
    expect(planSync(ex, []).remove).toHaveLength(desired.length)
    expect(planSync(ex.map((e) => ({ ...e, status: 'completado' as const })), []).remove).toEqual([])
  })
  it('los eventos manuales nunca se tocan', () => {
    const manual: ExistingEvent = { id: 'm1', sourceKey: null, origin: 'manual', status: 'pendiente', title: 'Limpiar', description: null, category: 'mantenimiento', eventDate: today, isAlert: false }
    expect(isPlanEmpty(planSync([manual], []))).toBe(true)
  })
})


describe('avisos y próximas acciones', () => {
  const ev = (o: Partial<UpcomingEvent>): UpcomingEvent => ({
    id: 'x', title: 't', category: 'alimentacion', origin: 'calculado', status: 'pendiente', isAlert: false, eventDate: '2027-01-10', sourceKey: null, ...o,
  })
  const today = '2027-01-10'

  it('vencido = abierto y anterior a hoy; los completados no vencen', () => {
    expect(isOverdue(ev({ eventDate: '2027-01-09' }), today)).toBe(true)
    expect(isOverdue(ev({ eventDate: '2027-01-09', status: 'pospuesto' }), today)).toBe(true)
    expect(isOverdue(ev({ eventDate: '2027-01-09', status: 'completado' }), today)).toBe(false)
    expect(isOverdue(ev({ eventDate: today }), today)).toBe(false)
  })

  it('las alertas se avisan dentro de la ventana configurada', () => {
    const events = [
      ev({ id: 'a', isAlert: true, eventDate: '2027-01-15' }),
      ev({ id: 'b', isAlert: true, eventDate: '2027-01-16' }),
      ev({ id: 'c', isAlert: false, eventDate: '2027-01-11' }),
      ev({ id: 'd', isAlert: true, eventDate: '2027-01-08' }),
    ]
    const r = dueAlerts(events, today, 5)
    expect(r.alerts.map((e) => e.id)).toEqual(['a'])
    expect(r.overdue.map((e) => e.id)).toEqual(['d'])
    expect(dueAlerts(events, today, 0).alerts).toEqual([])
  })

  it('devuelve el evento abierto más próximo de cada tipo', () => {
    const events = [
      ev({ id: '1', sourceKey: 'feed:buy:t:2027-01-01', eventDate: '2027-02-01' }),
      ev({ id: '2', sourceKey: 'feed:buy:t:2026-12-01', eventDate: '2027-01-20' }),
      ev({ id: '3', sourceKey: 'feed:buy:t:2026-11-01', eventDate: '2027-01-05', status: 'completado' }),
      ev({ id: '4', sourceKey: 'litter:strawbuy:g:2027-01-01', eventDate: '2027-01-14', category: 'cama_compost' }),
      ev({ id: '5', sourceKey: 'litter:conditions:g:2027-01-01', eventDate: '2027-01-12', category: 'cama_compost' }),
      ev({ id: '6', sourceKey: 'litter:review:g:2027-01-01', eventDate: '2027-01-30', category: 'cama_compost' }),
      ev({ id: '7', origin: 'manual', category: 'mantenimiento', eventDate: '2027-01-11' }),
      ev({ id: '8', origin: 'manual', category: 'alimentacion', eventDate: '2027-01-09' }),
    ]
    const n = nextActions(events)
    expect(n.compra_pienso?.id).toBe('2')
    expect(n.compra_paja?.id).toBe('4')
    expect(n.revision_cama?.id).toBe('5')
    expect(n.mantenimiento?.id).toBe('7')
    expect(nextActions([]).compra_pienso).toBeNull()
  })
})
