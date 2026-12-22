export interface Flock {
  id: string
  name: string
  breed: string
  breed_profile: 'hibrida_comercial' | 'ligera' | 'rustica_mixta' | 'pesada'
  hen_count: number
  unproductive_count: number
  condition_factor: number
  birth_date: string | null
  birth_date_estimated: boolean
  laying_start_date: string | null
  farm_type: 'ecologica' | 'campera' | 'suelo' | 'convencional'
  status: 'produccion' | 'recria' | 'descanso'
  laying_rate_manual: number | null
  notes: string | null
  bird_type: 'ponedoras' | 'recria' | 'pollitas'
  feed_type_id: string | null
  feed_grams_per_hen: number | null
  feed_min_grams: number | null
  feed_max_grams: number | null
}

export interface HenHistoryRow {
  id: string
  group_id: string
  change_date: string
  delta: number
  reason: 'incorporacion' | 'baja' | 'mortalidad' | 'ajuste'
  count_after: number
  notes: string | null
}

export interface EggCollection {
  id: string
  group_id: string
  collection_date: string
  collected: number
  broken: number
  defective: number
  for_consumption: number
  for_sale: number
  notes: string | null
}

export interface Settings {
  latitude: number
  laying_rate_manual: number | null
}

export interface FeedType { id: string; name: string; bird_type: string; notes: string | null }

export interface FeedPurchase {
  id: string; feed_type_id: string; purchase_date: string; quantity_kg: number; total_price: number
  price_per_kg: number; supplier: string | null; lot: string | null; expiry_date: string | null
  notes: string | null; voided_at: string | null
}

export interface FeedMovement {
  id: string; feed_type_id: string; movement_date: string
  movement_type: 'compra' | 'consumo' | 'ajuste' | 'perdida'; quantity_kg: number
  purchase_id: string | null; notes: string | null; created_at: string
}

export interface FeedConsumption {
  id: string; group_id: string; feed_type_id: string; consumption_date: string
  grams_per_hen: number; total_kg: number; notes: string | null
}

export interface FeedSettings { feed_margin_days: number; feed_delivery_days: number; feed_cover_days: number }

export interface FeedAnalysisRow {
  id: string
  product_name: string
  target_stage: 'puesta' | 'prepuesta' | 'recria' | 'pollitas'
  feed_type_id: string | null
  source: 'foto' | 'manual'
  extracted: Record<string, { value: number | null; origin: 'declarado' | 'inferido' | 'desconocido' }>
  score: number | null
  category: 'optimo' | 'aceptable' | 'incompleto' | 'no_recomendado' | null
  findings: Record<string, unknown>
  created_at: string
  ingredients: { id: string; name: string; inclusion_pct: number | null; origin: 'declarado' | 'inferido' | 'desconocido'; position: number | null }[]
}

export interface BeddingMaterial {
  id: string; name: string; kind: 'paja' | 'viruta' | 'serrin' | 'hojas' | 'deyecciones' | 'otro'
  dry_matter_pct: number; carbon_pct_dm: number; nitrogen_pct_dm: number
  bulk_density_kg_m3: number | null; is_estimate: boolean; source_note: string | null
}

export interface BeddingAddition {
  id: string; group_id: string | null; material_id: string; addition_date: string
  quantity_kg: number; moisture_pct: number | null; notes: string | null
}

export interface BeddingCondition {
  id: string; group_id: string | null; measured_on: string; moisture_pct: number | null; temperature_c: number | null
  odor: 'ninguno' | 'tierra' | 'amoniaco_leve' | 'amoniaco_fuerte' | 'putrido' | null
  compaction: 'suelta' | 'normal' | 'compactada' | null
  wet_zones: boolean | null; decomposition: 'ninguna' | 'inicial' | 'avanzada' | null
  hygiene: 'buena' | 'regular' | 'mala' | null; notes: string | null
}

export interface CoopConfig {
  id: string; group_id: string; area_m2: number | null
  floor_type: 'tierra' | 'hormigon' | 'madera' | 'rejilla' | 'otro' | null
  thickness_cm: number | null; renewal_days: number; min_days_for_compost: number; litter_start_date: string
  carbon_material_id: string | null; nitrogen_material_id: string | null; cn_target: number | null
}

export interface CompostBatch { id: string; name: string; started_on: string | null; source_notes: string | null; status: 'planificado' | 'activo' | 'maduracion' | 'terminado' }
export interface CompostMeasurement { id: string; batch_id: string; measured_on: string; temperature_c: number | null; moisture_pct: number | null; turned: boolean; notes: string | null }

export interface CalendarEvent {
  id: string; title: string; description: string | null
  category: 'alimentacion' | 'cama_compost' | 'produccion' | 'mantenimiento'
  origin: 'manual' | 'calculado'; status: 'pendiente' | 'completado' | 'pospuesto'
  is_alert: boolean; event_date: string; postponed_from: string | null; source_key: string | null
  recurrence_days: number | null; completed_at: string | null
}
