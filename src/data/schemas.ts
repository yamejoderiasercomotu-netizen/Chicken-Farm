import { z } from 'zod'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha no válida')
const optionalText = z.string().trim().max(500).optional().or(z.literal(''))

export const breedProfileSchema = z.enum(['hibrida_comercial', 'ligera', 'rustica_mixta', 'pesada'])
export const farmTypeSchema = z.enum(['ecologica', 'campera', 'suelo', 'convencional'])
export const flockStatusSchema = z.enum(['produccion', 'recria', 'descanso'])

export const flockFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Introduce un nombre').max(80),
    breed: z.string().trim().min(1, 'Introduce la raza o estirpe').max(80),
    breed_profile: breedProfileSchema,
    hen_count: z.number({ error: 'Introduce un número' }).int().min(0).max(100000),
    unproductive_count: z.number({ error: 'Introduce un número' }).int().min(0),
    birth_date: isoDate.optional().or(z.literal('')),
    age_months: z.number().min(0).max(240).optional(),
    laying_start_date: isoDate.optional().or(z.literal('')),
    farm_type: farmTypeSchema,
    status: flockStatusSchema,
    condition_factor: z.number().min(0.5).max(1),
    laying_rate_manual_pct: z.number().min(0).max(100).optional(),
    notes: optionalText,
  })
  .refine((v) => v.unproductive_count <= v.hen_count, {
    path: ['unproductive_count'],
    message: 'No pueden ser más que el total de gallinas',
  })
  .refine((v) => Boolean(v.birth_date) || v.age_months != null, {
    path: ['birth_date'],
    message: 'Indica la fecha de nacimiento o la edad en meses',
  })
export type FlockForm = z.infer<typeof flockFormSchema>

export const henChangeSchema = z.object({
  change_date: isoDate,
  kind: z.enum(['incorporacion', 'baja', 'mortalidad']),
  amount: z.number({ error: 'Introduce un número' }).int().min(1, 'Mínimo 1'),
  notes: optionalText,
})
export type HenChangeForm = z.infer<typeof henChangeSchema>

export const eggFormSchema = z
  .object({
    collection_date: isoDate,
    collected: z.number({ error: 'Introduce un número' }).int().min(0),
    broken: z.number({ error: 'Introduce un número' }).int().min(0),
    defective: z.number({ error: 'Introduce un número' }).int().min(0),
    for_consumption: z.number({ error: 'Introduce un número' }).int().min(0),
    for_sale: z.number({ error: 'Introduce un número' }).int().min(0),
    notes: optionalText,
  })
  .refine((v) => v.broken + v.defective <= v.collected, {
    path: ['broken'],
    message: 'Rotos + defectuosos no pueden superar los recogidos',
  })
  .refine((v) => v.for_consumption + v.for_sale <= v.collected - v.broken - v.defective, {
    path: ['for_consumption'],
    message: 'Consumo + venta no pueden superar los huevos aprovechables',
  })
export type EggForm = z.infer<typeof eggFormSchema>

export const loginSchema = z.object({
  email: z.email('Correo no válido'),
  password: z.string().min(6, 'Mínimo 6 caracteres'),
})
export type LoginForm = z.infer<typeof loginSchema>

const num = (msg = 'Introduce un número') => z.number({ error: msg })

export const feedTypeSchema = z.object({
  name: z.string().trim().min(1, 'Introduce un nombre').max(80),
  notes: optionalText,
})
export type FeedTypeForm = z.infer<typeof feedTypeSchema>

export const feedConfigSchema = z
  .object({
    bird_type: z.enum(['ponedoras', 'recria', 'pollitas']),
    feed_type_id: z.string().optional().or(z.literal('')),
    feed_grams_per_hen: num().min(1, 'Mínimo 1 g').max(400),
    feed_min_grams: num().min(1).max(400),
    feed_max_grams: num().min(1).max(400),
  })
  .refine((v) => v.feed_min_grams <= v.feed_max_grams, { path: ['feed_min_grams'], message: 'El mínimo no puede superar al máximo' })
export type FeedConfigForm = z.infer<typeof feedConfigSchema>

export const purchaseSchema = z.object({
  feed_type_id: z.string().min(1, 'Elige un pienso'),
  purchase_date: isoDate,
  quantity_kg: num().positive('Debe ser mayor que 0').max(100000),
  total_price: num().min(0, 'No puede ser negativo').max(1000000),
  supplier: optionalText,
  lot: optionalText,
  expiry_date: isoDate.optional().or(z.literal('')),
  notes: optionalText,
})
export type PurchaseForm = z.infer<typeof purchaseSchema>

export const consumptionSchema = z.object({
  group_id: z.string().min(1, 'Elige un lote'),
  feed_type_id: z.string().min(1, 'Elige un pienso'),
  consumption_date: isoDate,
  grams_per_hen: num().positive('Debe ser mayor que 0').max(400),
  notes: optionalText,
})
export type ConsumptionForm = z.infer<typeof consumptionSchema>

export const adjustmentSchema = z
  .object({
    feed_type_id: z.string().min(1, 'Elige un pienso'),
    movement_date: isoDate,
    kind: z.enum(['ajuste', 'perdida']),
    quantity_kg: num().max(100000),
    notes: z.string().trim().min(3, 'Explica el motivo').max(500),
  })
  .refine((v) => v.quantity_kg !== 0, { path: ['quantity_kg'], message: 'No puede ser 0' })
export type AdjustmentForm = z.infer<typeof adjustmentSchema>

export const feedSettingsSchema = z.object({
  feed_margin_days: num().int().min(0).max(120),
  feed_delivery_days: num().int().min(0).max(60),
  feed_cover_days: num().int().min(1).max(365),
})
export type FeedSettingsForm = z.infer<typeof feedSettingsSchema>

const optNutrient = (max: number) =>
  z.number().min(0).max(max).nullable().optional().or(z.nan().transform(() => null))

export const analysisFormSchema = z.object({
  product_name: z.string().trim().min(1, 'Pon un nombre al pienso').max(120),
  stage: z.enum(['puesta', 'prepuesta', 'recria', 'pollitas']),
  feed_type_id: z.string().optional().or(z.literal('')),
  protein: optNutrient(60), energy: optNutrient(5000), calcium: optNutrient(40), phosphorus: optNutrient(10),
  lysine: optNutrient(5), methionine: optNutrient(3), fiber: optNutrient(40), sodium: optNutrient(3),
  fat: optNutrient(40), ash: optNutrient(40),
  additives: z.string().trim().max(500).optional().or(z.literal('')),
  ingredients: z.array(z.object({
    name: z.string().trim().min(1, 'Nombre'),
    inclusion_pct: z.number().min(0).max(100).nullable().optional().or(z.nan().transform(() => null)),
  })).max(60),
})
export type AnalysisForm = z.infer<typeof analysisFormSchema>

const optNum = (max: number) => z.number().min(0).max(max).nullable().optional().or(z.nan().transform(() => null))
const optPos = (max: number) => z.number().positive().max(max).nullable().optional().or(z.nan().transform(() => null))

export const materialSchema = z.object({
  name: z.string().trim().min(1, 'Introduce un nombre').max(80),
  kind: z.enum(['paja', 'viruta', 'serrin', 'hojas', 'deyecciones', 'otro']),
  dry_matter_pct: z.number({ error: 'Introduce un número' }).gt(0, 'Mayor que 0').max(100, 'Máximo 100'),
  carbon_pct_dm: z.number({ error: 'Introduce un número' }).min(0).max(100),
  nitrogen_pct_dm: z.number({ error: 'Introduce un número' }).gt(0, 'Mayor que 0').max(100),
  bulk_density_kg_m3: optPos(1000),
  source_note: optionalText,
})
export type MaterialForm = z.infer<typeof materialSchema>

export const coopConfigSchema = z.object({
  group_id: z.string().min(1, 'Elige un lote'),
  area_m2: optPos(10000),
  floor_type: z.enum(['tierra', 'hormigon', 'madera', 'rejilla', 'otro']),
  thickness_cm: optPos(100),
  renewal_days: z.number({ error: 'Introduce un número' }).int().min(1).max(365),
  min_days_for_compost: z.number({ error: 'Introduce un número' }).int().min(1).max(730),
  carbon_material_id: z.string().optional().or(z.literal('')),
  nitrogen_material_id: z.string().optional().or(z.literal('')),
  cn_target: optPos(100),
  // Solo en la primera configuración:
  litter_start_date: isoDate,
  initial_material_id: z.string().optional().or(z.literal('')),
  initial_kg: optPos(100000),
  initial_moisture_pct: optNum(100),
})
export type CoopConfigForm = z.infer<typeof coopConfigSchema>

export const additionSchema = z.object({
  group_id: z.string().min(1, 'Elige un lote'),
  material_id: z.string().min(1, 'Elige un material'),
  addition_date: isoDate,
  quantity_kg: z.number({ error: 'Introduce un número' }).positive('Mayor que 0').max(100000),
  moisture_pct: optNum(100),
  notes: optionalText,
})
export type AdditionForm = z.infer<typeof additionSchema>

export const conditionSchema = z.object({
  group_id: z.string().min(1, 'Elige un lote'),
  measured_on: isoDate,
  moisture_pct: optNum(100),
  temperature_c: z.number().min(-30).max(100).nullable().optional().or(z.nan().transform(() => null)),
  odor: z.enum(['', 'ninguno', 'tierra', 'amoniaco_leve', 'amoniaco_fuerte', 'putrido']),
  compaction: z.enum(['', 'suelta', 'normal', 'compactada']),
  wet_zones: z.enum(['', 'si', 'no']),
  decomposition: z.enum(['', 'ninguna', 'inicial', 'avanzada']),
  hygiene: z.enum(['', 'buena', 'regular', 'mala']),
  notes: optionalText,
})
export type ConditionForm = z.infer<typeof conditionSchema>

export const newLitterSchema = z.object({
  date: isoDate,
  material_id: z.string().min(1, 'Elige un material'),
  wet_kg: z.number({ error: 'Introduce un número' }).positive('Mayor que 0').max(100000),
  moisture_pct: optNum(100),
})
export type NewLitterForm = z.infer<typeof newLitterSchema>

export const batchSchema = z.object({
  name: z.string().trim().min(1, 'Introduce un nombre').max(80),
  started_on: isoDate.optional().or(z.literal('')),
  source_notes: optionalText,
})
export type BatchForm = z.infer<typeof batchSchema>

export const measurementSchema = z.object({
  batch_id: z.string().min(1, 'Elige un lote de compost'),
  measured_on: isoDate,
  temperature_c: z.number().min(-30).max(100).nullable().optional().or(z.nan().transform(() => null)),
  moisture_pct: optNum(100),
  turned: z.boolean(),
  notes: optionalText,
})
export type MeasurementForm = z.infer<typeof measurementSchema>

export const eventFormSchema = z.object({
  title: z.string().trim().min(1, 'Introduce un título').max(120),
  category: z.enum(['alimentacion', 'cama_compost', 'produccion', 'mantenimiento']),
  event_date: isoDate,
  description: optionalText,
  is_alert: z.boolean(),
  recurrence_days: z.number({ error: 'Introduce un número' }).int('Debe ser un número entero').min(1, 'Mínimo 1 día').max(730, 'Máximo 730 días').nullable(),
})
export type EventForm = z.infer<typeof eventFormSchema>

export const alertDaysSchema = z.number({ error: 'Introduce un número' }).int().min(0, 'No puede ser negativo').max(60, 'Máximo 60 días')
