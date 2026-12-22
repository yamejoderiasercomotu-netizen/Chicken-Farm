/**
 * Rangos de referencia por etapa productiva (composición del pienso completo, base «tal cual»).
 *
 * ESTIMACIÓN: valores orientativos y redondeados, coherentes con los órdenes de magnitud de las guías de
 * manejo de estirpes comerciales de ponedoras (Lohmann, Hy-Line, ISA) y de NRC, "Nutrient Requirements of
 * Poultry" (1994). NO son una transcripción de una tabla concreta: los requerimientos varían con la estirpe,
 * la edad, el consumo y la temperatura. Deben contrastarse con la guía de la estirpe propia (ver docs/formulas.md).
 *
 * Cada rango tiene una zona óptima [optMin, optMax] y límites absolutos [absMin, absMax]:
 * dentro de la óptima la adecuación es 100; entre la óptima y el límite absoluto decae linealmente a 0;
 * fuera del límite absoluto se considera un desequilibrio importante.
 */
export type Stage = 'puesta' | 'prepuesta' | 'recria' | 'pollitas'
export type NutrientKey =
  | 'protein' | 'energy' | 'calcium' | 'phosphorus' | 'lysine' | 'methionine' | 'fiber' | 'sodium' | 'fat'

export interface Range { optMin: number; optMax: number; absMin: number; absMax: number }

export const STAGE_LABELS: Record<Stage, string> = {
  puesta: 'Puesta (ponedoras en producción)',
  prepuesta: 'Prepuesta (≈ 16-18 semanas hasta el 2 % de puesta)',
  recria: 'Recría (≈ 8-16 semanas)',
  pollitas: 'Pollitas (arranque, 0-8 semanas)',
}

export const NUTRIENTS: Record<NutrientKey, { label: string; unit: string; weight: number; essential: boolean }> = {
  protein: { label: 'Proteína bruta', unit: '%', weight: 20, essential: true },
  energy: { label: 'Energía metabolizable', unit: 'kcal/kg', weight: 10, essential: false },
  calcium: { label: 'Calcio', unit: '%', weight: 20, essential: true },
  phosphorus: { label: 'Fósforo total', unit: '%', weight: 10, essential: true },
  lysine: { label: 'Lisina', unit: '%', weight: 8, essential: false },
  methionine: { label: 'Metionina', unit: '%', weight: 8, essential: false },
  fiber: { label: 'Fibra bruta', unit: '%', weight: 8, essential: false },
  sodium: { label: 'Sodio', unit: '%', weight: 6, essential: false },
  fat: { label: 'Grasa bruta', unit: '%', weight: 5, essential: false },
}

export const REFERENCES: Record<Stage, Record<NutrientKey, Range>> = {
  puesta: {
    protein: { optMin: 16, optMax: 18.5, absMin: 13.5, absMax: 22 },
    energy: { optMin: 2650, optMax: 2900, absMin: 2400, absMax: 3150 },
    calcium: { optMin: 3.5, optMax: 4.3, absMin: 2.5, absMax: 5.2 },
    phosphorus: { optMin: 0.5, optMax: 0.75, absMin: 0.4, absMax: 1.0 },
    lysine: { optMin: 0.75, optMax: 0.95, absMin: 0.55, absMax: 1.3 },
    methionine: { optMin: 0.36, optMax: 0.5, absMin: 0.26, absMax: 0.8 },
    fiber: { optMin: 2.5, optMax: 5.5, absMin: 1, absMax: 8 },
    sodium: { optMin: 0.15, optMax: 0.2, absMin: 0.1, absMax: 0.32 },
    fat: { optMin: 3, optMax: 6.5, absMin: 1.5, absMax: 9 },
  },
  prepuesta: {
    protein: { optMin: 16, optMax: 18.5, absMin: 14, absMax: 22 },
    energy: { optMin: 2650, optMax: 2900, absMin: 2400, absMax: 3150 },
    calcium: { optMin: 2, optMax: 2.8, absMin: 1.2, absMax: 3.6 },
    phosphorus: { optMin: 0.5, optMax: 0.75, absMin: 0.4, absMax: 1.0 },
    lysine: { optMin: 0.75, optMax: 0.95, absMin: 0.55, absMax: 1.3 },
    methionine: { optMin: 0.36, optMax: 0.5, absMin: 0.26, absMax: 0.8 },
    fiber: { optMin: 2.5, optMax: 5.5, absMin: 1, absMax: 8 },
    sodium: { optMin: 0.15, optMax: 0.2, absMin: 0.1, absMax: 0.32 },
    fat: { optMin: 3, optMax: 6.5, absMin: 1.5, absMax: 9 },
  },
  recria: {
    protein: { optMin: 15, optMax: 18, absMin: 12.5, absMax: 21 },
    energy: { optMin: 2650, optMax: 2900, absMin: 2400, absMax: 3150 },
    calcium: { optMin: 0.9, optMax: 1.2, absMin: 0.6, absMax: 1.7 },
    phosphorus: { optMin: 0.5, optMax: 0.8, absMin: 0.4, absMax: 1.0 },
    lysine: { optMin: 0.6, optMax: 0.9, absMin: 0.45, absMax: 1.2 },
    methionine: { optMin: 0.3, optMax: 0.45, absMin: 0.22, absMax: 0.7 },
    fiber: { optMin: 3, optMax: 6, absMin: 1.5, absMax: 9 },
    sodium: { optMin: 0.15, optMax: 0.2, absMin: 0.1, absMax: 0.32 },
    fat: { optMin: 2.5, optMax: 6, absMin: 1.5, absMax: 9 },
  },
  pollitas: {
    protein: { optMin: 19, optMax: 21.5, absMin: 16.5, absMax: 24 },
    energy: { optMin: 2800, optMax: 3000, absMin: 2600, absMax: 3200 },
    calcium: { optMin: 0.9, optMax: 1.1, absMin: 0.6, absMax: 1.5 },
    phosphorus: { optMin: 0.6, optMax: 0.8, absMin: 0.45, absMax: 1.0 },
    lysine: { optMin: 1.0, optMax: 1.3, absMin: 0.8, absMax: 1.6 },
    methionine: { optMin: 0.42, optMax: 0.55, absMin: 0.32, absMax: 0.85 },
    fiber: { optMin: 2.5, optMax: 5, absMin: 1, absMax: 7 },
    sodium: { optMin: 0.15, optMax: 0.2, absMin: 0.1, absMax: 0.3 },
    fat: { optMin: 3, optMax: 6, absMin: 2, absMax: 9 },
  },
}

/** Ingredientes que merecen atención (no se penalizan por su posición en la lista, solo por su naturaleza). */
export interface IngredientFlag { pattern: RegExp; label: string; severity: 'atencion' | 'critico'; note: string }

export const INGREDIENT_FLAGS: IngredientFlag[] = [
  { pattern: /\burea\b/i, label: 'Urea', severity: 'critico', note: 'Fuente de nitrógeno no proteico: las aves no la aprovechan y puede ser perjudicial.' },
  { pattern: /(haba|semilla)s? de soja (cruda|sin tostar)|soja cruda/i, label: 'Soja cruda', severity: 'critico', note: 'Sin tratamiento térmico contiene factores antinutritivos.' },
  { pattern: /colza|canola/i, label: 'Colza', severity: 'atencion', note: 'Contiene glucosinolatos; en niveles altos puede afectar a la tiroides y, en algunas estirpes de huevo marrón, dar olor a pescado en el huevo.' },
  { pattern: /algod[oó]n|gosipol/i, label: 'Algodón', severity: 'atencion', note: 'El gosipol limita su uso; puede afectar a la calidad del huevo en niveles altos.' },
  { pattern: /centeno/i, label: 'Centeno', severity: 'atencion', note: 'Rico en polisacáridos no amiláceos: puede aumentar la viscosidad intestinal y empeorar la calidad de las deyecciones.' },
  { pattern: /sorgo/i, label: 'Sorgo', severity: 'atencion', note: 'Las variedades con taninos reducen el aprovechamiento de la proteína.' },
  { pattern: /cebada/i, label: 'Cebada', severity: 'atencion', note: 'Aporta β-glucanos y fibra; en niveles altos suele requerir enzimas.' },
  { pattern: /grasa (de )?(reciclad|usad)|aceite (de )?fritura/i, label: 'Grasa reciclada', severity: 'atencion', note: 'La calidad (oxidación, contaminantes) es muy variable.' },
]

/** Aditivos que no corresponden a ciertas etapas (según normativa de la UE; verificar la vigente). */
export interface AdditiveFlag { pattern: RegExp; label: string; stages: Stage[]; severity: 'atencion' | 'critico'; note: string }

export const ADDITIVE_FLAGS: AdditiveFlag[] = [
  {
    pattern: /monensina|salinomicina|narasina|maduramicina|lasalocid|robenidina|decoquinato|diclazuril|halofuginona|amprolio/i,
    label: 'Coccidiostato', stages: ['puesta', 'prepuesta'], severity: 'critico',
    note: 'Los coccidiostatos no están autorizados en gallinas ponedoras en producción: pueden dejar residuos en el huevo y exigen un periodo de espera. Es normal en piensos de arranque y recría.',
  },
  {
    pattern: /avilamicina|bacitracina|flavomicina|virginiamicina|promotor(es)? de crecimiento/i,
    label: 'Promotor de crecimiento antibiótico', stages: ['puesta', 'prepuesta', 'recria', 'pollitas'], severity: 'critico',
    note: 'Los antibióticos como promotores de crecimiento están prohibidos en la UE desde 2006.',
  },
]
