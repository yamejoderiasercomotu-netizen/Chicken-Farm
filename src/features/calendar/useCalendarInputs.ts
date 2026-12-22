import { useMemo } from 'react'
import type { CalendarInputs } from '@/domain/calendar'
import { isUnderperforming, mondayOf } from '@/domain/calendar'
import { actualStats, flockHensAt, flockRateAt } from '@/domain/eggs'
import { addDays, toISODate } from '@/lib/dates'
import { buildLitterModel, realRateSinceLitter, useLitterQueries } from '@/features/bedding/useLitterData'
import { useFarmData } from '@/features/farm/useFarmData'
import { useFeedData } from '@/features/feed/useFeedData'

/**
 * Reúne los datos de todos los módulos y los convierte en las entradas del generador de eventos.
 * `ready` es false mientras algún dato esté cargando o haya fallado: en ese caso NO se debe sincronizar
 * (con datos incompletos se borrarían eventos válidos).
 */
export function useCalendarInputs(): { inputs: CalendarInputs | null; ready: boolean } {
  const farm = useFarmData()
  const feed = useFeedData(farm.flocks)
  const q = useLitterQueries()
  const ready = !farm.isLoading && !feed.isLoading && !q.isLoading && !farm.error && !feed.error && !q.error

  const inputs = useMemo<CalendarInputs | null>(() => {
    if (!ready) return null
    const today = toISODate()

    const feedIn: CalendarInputs['feed'] = feed.perType.map((p) => {
      const purchases = feed.purchases.filter((x) => x.feed_type_id === p.type.id && !x.voided_at).map((x) => x.purchase_date).sort()
      return {
        typeId: p.type.id, typeName: p.type.name, dailyKg: p.dailyKg, stockKg: p.stock, marginDays: feed.settings.feed_margin_days,
        forecast: p.forecast ? { days: p.forecast.days, depletionDate: p.forecast.depletionDate, buyDate: p.forecast.buyDate, buyOverdue: p.forecast.buyOverdue } : null,
        recommendedKg: p.recommendedKg, lastPurchaseDate: purchases.at(-1) ?? null,
        lots: p.lots.map((l) => ({ id: l.id, expiryDate: l.expiryDate, remainingKg: l.remainingKg })),
      }
    })

    const litter: CalendarInputs['litter'] = []
    for (const flock of farm.flocks) {
      const input = farm.flockInputs.find((f) => f.id === flock.id)
      const cfg = q.configs.find((c) => c.group_id === flock.id)
      if (!input || !cfg) continue
      const m = buildLitterModel(flock, input, q, farm.latitude, realRateSinceLitter(input, farm.eggs, flock.id, cfg.litter_start_date))
      if (!m) continue
      litter.push({
        groupId: flock.id, groupName: flock.name, start: m.start, lastAdditionDate: m.adds.map((a) => a.date).sort().at(-1) ?? m.start,
        reviewDate: m.reviewDate, minDays: cfg.min_days_for_compost, prediction: m.prediction, strawName: m.carbonMat?.name ?? null,
        lastConditionDate: q.conditions.filter((c) => c.group_id === flock.id).map((c) => c.measured_on).sort().at(-1) ?? null,
        readiness: m.readiness.readiness,
      })
    }

    const compost: CalendarInputs['compost'] = q.batches.map((b) => {
      const ms = q.measurements.filter((x) => x.batch_id === b.id).sort((a, z) => a.measured_on.localeCompare(z.measured_on))
      const last = ms.at(-1)
      return {
        batchId: b.id, name: b.name, status: b.status, startedOn: b.started_on, lastMeasurementDate: last?.measured_on ?? null,
        lastTemperatureC: last?.temperature_c ?? null, lastTurnDate: ms.filter((x) => x.turned).at(-1)?.measured_on ?? null,
      }
    })

    // Producción: lotes en puesta con tasa prevista calculable
    const layers = farm.flockInputs.filter((f) => f.status === 'produccion')
    const todayEggs = new Set(farm.eggs.filter((e) => e.collection_date === today).map((e) => e.group_id))
    const from = addDays(today, -13)
    const underperforming: CalendarInputs['production']['underperforming'] = []
    for (const f of layers) {
      if (flockRateAt(f, today, farm.latitude) == null) continue
      const recs = farm.eggs.filter((e) => e.group_id === f.id && e.collection_date >= from && e.collection_date <= today)
        .map((e) => ({ date: e.collection_date, collected: e.collected, broken: e.broken, defective: e.defective }))
      const st = actualStats(recs, (d) => flockHensAt(f, d), (d) => flockRateAt(f, d, farm.latitude) ?? 0)
      if (st.realRate == null || !isUnderperforming({ recordedDays: st.recordedDays, collected: st.totalCollected, expected: st.expectedOnRecordedDays })) continue
      const henDays = st.totalCollected / st.realRate
      underperforming.push({
        groupId: f.id, groupName: farm.flocks.find((x) => x.id === f.id)?.name ?? '', weekKey: mondayOf(today),
        realRate: st.realRate, expectedRate: st.expectedOnRecordedDays / henDays,
      })
    }

    return {
      today, feed: feedIn, litter, compost,
      production: { hasFlocks: layers.length > 0, eggsRecordedToday: layers.every((f) => todayEggs.has(f.id)), underperforming },
    }
  }, [ready, farm, feed, q])

  return { inputs, ready }
}
