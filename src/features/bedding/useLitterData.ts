import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  getCnRange, listAdditions, listAnalyses, listBatches, listConditions, listCoopConfigs, listMaterials, listMeasurements,
} from '@/data/repositories'
import type { Flock } from '@/data/types'
import {
  assessReadiness, daysBetween, litterState, litterTimeline, manureEstimate, nextReviewDate, predictStrawAddition, recommendation,
  type Addition, type Condition, type DailyFlow, type Material,
} from '@/domain/compost'
import { flockHensAt, flockRateAt, type FlockInput } from '@/domain/eggs'
import { addDays, toISODate } from '@/lib/dates'

const toMaterial = (m: { dry_matter_pct: number; carbon_pct_dm: number; nitrogen_pct_dm: number }): Material => ({
  dryMatterPct: m.dry_matter_pct, carbonPctDM: m.carbon_pct_dm, nitrogenPctDM: m.nitrogen_pct_dm,
})

export function useLitterQueries() {
  const materials = useQuery({ queryKey: ['materials'], queryFn: listMaterials })
  const configs = useQuery({ queryKey: ['coop-configs'], queryFn: listCoopConfigs })
  const additions = useQuery({ queryKey: ['additions'], queryFn: listAdditions })
  const conditions = useQuery({ queryKey: ['conditions'], queryFn: listConditions })
  const batches = useQuery({ queryKey: ['batches'], queryFn: listBatches })
  const measurements = useQuery({ queryKey: ['measurements'], queryFn: listMeasurements })
  const analyses = useQuery({ queryKey: ['analyses'], queryFn: listAnalyses })
  const range = useQuery({ queryKey: ['cn-range'], queryFn: getCnRange })
  const all = [materials, configs, additions, conditions, batches, measurements, analyses, range]
  return {
    materials: materials.data ?? [], configs: configs.data ?? [], additions: additions.data ?? [], conditions: conditions.data ?? [],
    batches: batches.data ?? [], measurements: measurements.data ?? [], analyses: analyses.data ?? [], range: range.data ?? { min: 25, max: 30 },
    isLoading: all.some((q) => q.isLoading),
    error: (all.find((q) => q.error)?.error ?? null) as Error | null,
  }
}

type Q = ReturnType<typeof useLitterQueries>

export function useLitterModel(flock: Flock | undefined, flockInput: FlockInput | undefined, q: Q, latitude: number, realRate: number | null) {
  return useMemo(() => buildLitterModel(flock, flockInput, q, latitude, realRate), [flock, flockInput, q, latitude, realRate])
}

/** Tasa de puesta real desde que empezó la cama (≥ 3 registros), o null. */
export function realRateSinceLitter(flockInput: FlockInput, records: { group_id: string; collection_date: string; collected: number }[], flockId: string, since: string): number | null {
  const recs = records.filter((e) => e.group_id === flockId && e.collection_date >= since)
  if (recs.length < 3) return null
  const hd = recs.reduce((s, r) => s + flockHensAt(flockInput, r.collection_date), 0)
  return hd > 0 ? recs.reduce((s, r) => s + r.collected, 0) / hd : null
}

export function buildLitterModel(flock: Flock | undefined, flockInput: FlockInput | undefined, q: Q, latitude: number, realRate: number | null) {
  {
    if (!flock || !flockInput) return null
    const config = q.configs.find((c) => c.group_id === flock.id)
    if (!config) return null
    const today = toISODate()
    const start = config.litter_start_date
    const matById = new Map(q.materials.map((m) => [m.id, m]))
    const adds: Addition[] = q.additions
      .filter((a) => a.group_id === flock.id && a.addition_date >= start && matById.has(a.material_id))
      .map((a) => ({ date: a.addition_date, wetKg: a.quantity_kg, material: toMaterial(matById.get(a.material_id)!) }))

    const carbonMat = matById.get(config.carbon_material_id ?? '') ?? q.materials.find((m) => m.kind === 'paja') ?? null
    const nitrogenMat = matById.get(config.nitrogen_material_id ?? '') ?? q.materials.find((m) => m.kind === 'deyecciones') ?? null
    const target = config.cn_target ?? (q.range.min + q.range.max) / 2

    // Hen-días de cada día de la cama
    const days: string[] = []
    for (let d = start; d <= today; d = addDays(d, 1)) days.push(d)
    const henByDay = days.map((d) => ({ date: d, hens: flockHensAt(flockInput, d) }))
    const henDays = henByDay.reduce((s, x) => s + x.hens, 0)

    // Proteína del pienso: análisis más reciente del pienso asignado al lote (datos del usuario)
    const analysis = flock.feed_type_id ? q.analyses.find((a) => a.feed_type_id === flock.feed_type_id && a.extracted?.protein?.value != null) : undefined
    const crudeProtein = analysis?.extracted.protein?.value ?? null

    const modelRate = flockRateAt(flockInput, today, latitude)
    const eggsPerHenDay = flock.bird_type === 'ponedoras' ? (realRate ?? modelRate ?? 0) : 0
    const extraAssumptions: string[] = []
    if (flock.bird_type === 'ponedoras') {
      extraAssumptions.push(realRate != null ? 'Huevos por gallina: tasa de puesta real registrada.' : modelRate != null ? 'Huevos por gallina: tasa de puesta estimada por el modelo (no hay registros suficientes).' : 'No hay datos de puesta: se ha supuesto 0 huevos, lo que sobrestima el nitrógeno excretado.')
    }

    const grams = flock.feed_grams_per_hen
    const perHenDay = grams != null ? manureEstimate({ birdType: flock.bird_type, henDays: 1, gramsPerHenDay: grams, crudeProteinPct: crudeProtein, eggsPerHenDay }) : null
    const manure = grams != null ? manureEstimate({ birdType: flock.bird_type, henDays, gramsPerHenDay: grams, crudeProteinPct: crudeProtein, eggsPerHenDay }) : null
    if (manure) manure.assumptions.push(...extraAssumptions)

    const state = litterState(adds, manure, q.range)
    const status = manure ? state.status : 'datos_insuficientes'

    const flows: DailyFlow[] = perHenDay
      ? henByDay.map((x) => ({ date: x.date, manureDmKg: perHenDay.dmKg.central * x.hens, manureCarbonKg: perHenDay.carbonKg.central * x.hens, manureNitrogenKg: perHenDay.nitrogenKg.central * x.hens }))
      : []
    const timeline = manure ? litterTimeline(adds, flows, start, today) : []

    const rec = manure && status !== 'equilibrado' ? recommendation(state, target, carbonMat ? toMaterial(carbonMat) : null, nitrogenMat ? toMaterial(nitrogenMat) : null) : { kind: 'ninguna' as const, needed: null }
    const nowHens = flockHensAt(flockInput, today)
    const dailyManure = perHenDay ? { carbonKg: perHenDay.carbonKg.central * nowHens, nitrogenKg: perHenDay.nitrogenKg.central * nowHens } : { carbonKg: 0, nitrogenKg: 0 }
    const prediction = manure
      ? predictStrawAddition({ state: { carbonKg: state.carbonKg.central, nitrogenKg: state.nitrogenKg.central }, dailyManure, range: q.range, target, straw: carbonMat ? toMaterial(carbonMat) : null, today })
      : ({ kind: 'sin_datos', note: 'Configura el consumo de pienso del lote (sección Pienso) para estimar las deyecciones.' } as const)

    const lastAddition = adds.map((a) => a.date).sort().at(-1) ?? start
    const reviewDate = nextReviewDate(lastAddition, config.renewal_days)
    const latest = q.conditions.find((c) => c.group_id === flock.id) // ya vienen ordenadas por fecha desc
    const cond: Condition | null = latest ? {
      measuredOn: latest.measured_on, moisturePct: latest.moisture_pct, temperatureC: latest.temperature_c, odor: latest.odor,
      compaction: latest.compaction, wetZones: latest.wet_zones, decomposition: latest.decomposition, hygiene: latest.hygiene,
    } : null
    const daysAccumulated = daysBetween(start, today)
    const readiness = assessReadiness({ daysAccumulated, minDays: config.min_days_for_compost, cnStatus: status, condition: cond, today })

    return {
      config, today, start, target, adds, state, status, manure, henDays, crudeProtein, timeline, rec, prediction, reviewDate,
      daysAccumulated, readiness, carbonMat, nitrogenMat, reviewOverdue: reviewDate <= today,
    }
  }
}
