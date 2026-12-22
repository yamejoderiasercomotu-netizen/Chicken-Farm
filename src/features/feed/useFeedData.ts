import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { getFeedSettings, listConsumption, listFeedTypes, listMovements, listPurchases } from '@/data/repositories'
import type { Flock } from '@/data/types'
import {
  dailyFeedKg, depletionForecast, feedAlerts, fifoRemaining, recommendedPurchaseKg, stockKg,
  type FeedAlert, type Movement,
} from '@/domain/feed'
import { toISODate } from '@/lib/dates'

export function useFeedData(flocks: Flock[]) {
  const types = useQuery({ queryKey: ['feed-types'], queryFn: listFeedTypes })
  const purchases = useQuery({ queryKey: ['feed-purchases'], queryFn: listPurchases })
  const movements = useQuery({ queryKey: ['feed-movements'], queryFn: listMovements })
  const consumption = useQuery({ queryKey: ['feed-consumption'], queryFn: listConsumption })
  const settings = useQuery({ queryKey: ['feed-settings'], queryFn: getFeedSettings })

  const today = toISODate()
  const cfg = settings.data ?? { feed_margin_days: 7, feed_delivery_days: 2, feed_cover_days: 30 }

  const perType = useMemo(() => {
    const mv: Movement[] = (movements.data ?? []).map((m) => ({ feedTypeId: m.feed_type_id, type: m.movement_type, kg: m.quantity_kg, date: m.movement_date }))
    return (types.data ?? []).map((t) => {
      // Todas las gallinas del lote comen, también las improductivas.
      const assigned = flocks.filter((f) => f.feed_type_id === t.id && f.feed_grams_per_hen != null)
      const dailyKg = assigned.reduce((s, f) => s + dailyFeedKg(f.hen_count, f.feed_grams_per_hen ?? 0), 0)
      const stock = stockKg(mv, t.id)
      const active = (purchases.data ?? []).filter((p) => p.feed_type_id === t.id && !p.voided_at)
      // Salida neta del almacén: consumos, pérdidas y ajustes (con sus correcciones), sin las anulaciones de compra
      // (esas ya excluyen su lote de la lista).
      const totalOut = -(movements.data ?? [])
        .filter((m) => m.feed_type_id === t.id && m.movement_type !== 'compra' && m.purchase_id == null)
        .reduce((s, m) => s + m.quantity_kg, 0)
      const lots = fifoRemaining(
        active.map((p) => ({ id: p.id, date: p.purchase_date, quantityKg: p.quantity_kg, expiryDate: p.expiry_date })),
        Math.max(0, totalOut),
      )
      const forecast = depletionForecast(stock, dailyKg, today, cfg.feed_margin_days, cfg.feed_delivery_days)
      const alerts: FeedAlert[] = feedAlerts({
        stockKg: stock, dailyKg, today, marginDays: cfg.feed_margin_days, deliveryDays: cfg.feed_delivery_days, lots,
      })
      return {
        type: t, stock, dailyKg, forecast, alerts, lots, hasConsumptionPlan: dailyKg > 0,
        recommendedKg: dailyKg > 0 ? recommendedPurchaseKg(stock, dailyKg, cfg.feed_cover_days) : null,
        movementCount: mv.filter((m) => m.feedTypeId === t.id).length,
      }
    })
  }, [types.data, movements.data, purchases.data, flocks, cfg.feed_margin_days, cfg.feed_delivery_days, cfg.feed_cover_days, today])

  return {
    types: types.data ?? [],
    purchases: purchases.data ?? [],
    movements: movements.data ?? [],
    consumption: consumption.data ?? [],
    settings: cfg,
    perType,
    isLoading: types.isLoading || purchases.isLoading || movements.isLoading || consumption.isLoading || settings.isLoading,
    error: (types.error ?? purchases.error ?? movements.error ?? consumption.error ?? settings.error) as Error | null,
  }
}
