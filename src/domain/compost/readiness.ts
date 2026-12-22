import type { CnStatus } from './balance'

/**
 * ¿Está la cama lista para retirarla y compostarla? Se valoran JUNTOS tiempo, humedad, temperatura, olor,
 * estructura, descomposición e higiene. Una relación C/N adecuada es necesaria pero NO suficiente.
 *
 * ESTIMACIÓN: los umbrales son criterios prácticos habituales, configurables, no normas.
 */
export type Level = 'ok' | 'aviso' | 'mal' | 'sin_dato' | 'info'

export interface Condition {
  measuredOn: string
  moisturePct: number | null
  temperatureC: number | null
  odor: 'ninguno' | 'tierra' | 'amoniaco_leve' | 'amoniaco_fuerte' | 'putrido' | null
  compaction: 'suelta' | 'normal' | 'compactada' | null
  wetZones: boolean | null
  decomposition: 'ninguna' | 'inicial' | 'avanzada' | null
  hygiene: 'buena' | 'regular' | 'mala' | null
}

export interface Criterion { key: string; label: string; level: Level; detail: string }
export type Readiness = 'listo' | 'casi' | 'no_listo' | 'datos_insuficientes'

export const READINESS_LABELS: Record<Readiness, string> = {
  listo: 'Lista para retirar y compostar', casi: 'Casi lista: hay aspectos por mejorar',
  no_listo: 'Todavía no recomendable', datos_insuficientes: 'Datos insuficientes para decidirlo',
}

export function assessReadiness(p: {
  daysAccumulated: number
  minDays: number
  cnStatus: CnStatus
  condition: Condition | null
  today: string
  /** Una medición más antigua que estos días se considera desfasada. */
  staleAfterDays?: number
}): { readiness: Readiness; criteria: Criterion[]; note: string } {
  const c = p.condition
  const stale = c ? daysBetween(c.measuredOn, p.today) > (p.staleAfterDays ?? 14) : false
  const m = stale ? null : c
  const criteria: Criterion[] = []

  criteria.push({
    key: 'tiempo', label: 'Tiempo de acumulación',
    level: p.daysAccumulated >= p.minDays ? 'ok' : 'aviso',
    detail: `${p.daysAccumulated} días de cama (mínimo orientativo ${p.minDays}).`,
  })
  criteria.push({
    key: 'cn', label: 'Relación C/N',
    level: p.cnStatus === 'equilibrado' ? 'ok' : p.cnStatus === 'datos_insuficientes' ? 'sin_dato' : 'aviso',
    detail: p.cnStatus === 'equilibrado' ? 'Dentro del objetivo (estimación).' : p.cnStatus === 'exceso_nitrogeno' ? 'Por debajo del objetivo: falta carbono.' : p.cnStatus === 'exceso_carbono' ? 'Por encima del objetivo: falta nitrógeno.' : 'Sin datos para estimarla.',
  })
  if (!m) criteria.push({ key: 'mediciones', label: 'Mediciones de campo', level: 'sin_dato', detail: stale ? `La última medición (${c?.measuredOn}) está desfasada: repítela.` : 'Aún no has registrado mediciones.' })

  const h = m?.moisturePct
  criteria.push({
    key: 'humedad', label: 'Humedad',
    level: h == null ? 'sin_dato' : h > 70 ? 'mal' : h >= 40 && h <= 65 ? 'ok' : 'aviso',
    detail: h == null ? 'Sin medir (prueba del puñado: debe humedecer la mano sin gotear).' : h > 70 ? `${h} %: demasiado húmeda, riesgo de falta de oxígeno.` : h < 40 ? `${h} %: algo seca, la actividad microbiana será lenta.` : h > 65 ? `${h} %: algo húmeda.` : `${h} %: adecuada.`,
  })
  const tmp = m?.temperatureC
  criteria.push({
    key: 'temperatura', label: 'Temperatura',
    level: tmp == null ? 'sin_dato' : 'info',
    detail: tmp == null ? 'Sin medir.' : tmp >= 45 ? `${tmp} °C: la masa ya se está calentando (proceso activo).` : `${tmp} °C: sin calentamiento activo; es normal en la cama del gallinero.`,
  })
  const o = m?.odor
  criteria.push({
    key: 'olor', label: 'Olor',
    level: o == null ? 'sin_dato' : o === 'ninguno' || o === 'tierra' ? 'ok' : o === 'amoniaco_leve' ? 'aviso' : 'mal',
    detail: o == null ? 'Sin anotar.' : o === 'amoniaco_fuerte' ? 'Amoniaco fuerte: exceso de nitrógeno; añade material carbonoso.' : o === 'putrido' ? 'Olor pútrido: condiciones sin oxígeno; airea y seca.' : o === 'amoniaco_leve' ? 'Amoniaco leve: vigila el balance C/N.' : 'Sin olores problemáticos.',
  })
  const k = m?.compaction
  criteria.push({
    key: 'estructura', label: 'Estructura',
    level: k == null && m?.wetZones == null ? 'sin_dato' : k === 'compactada' || m?.wetZones ? 'aviso' : 'ok',
    detail: k === 'compactada' ? 'Compactada: remueve para airear.' : m?.wetZones ? 'Hay zonas húmedas (bebederos, goteras).' : k == null ? 'Sin anotar.' : 'Suelta y sin zonas húmedas.',
  })
  const dec = m?.decomposition
  criteria.push({
    key: 'descomposicion', label: 'Descomposición',
    level: dec == null ? 'sin_dato' : 'info',
    detail: dec == null ? 'Sin anotar.' : dec === 'ninguna' ? 'Material aún sin descomponer: el compostaje parte de cero.' : dec === 'inicial' ? 'Descomposición inicial.' : 'Descomposición avanzada.',
  })
  const hy = m?.hygiene
  criteria.push({
    key: 'higiene', label: 'Condiciones higiénicas',
    level: hy == null ? 'sin_dato' : hy === 'buena' ? 'ok' : hy === 'regular' ? 'aviso' : 'mal',
    detail: hy == null ? 'Sin valorar (plagas, parásitos, aspecto).' : hy === 'mala' ? 'Mala: retírala antes y revisa la limpieza del gallinero.' : hy === 'regular' ? 'Regular.' : 'Buena.',
  })

  const mal = criteria.some((x) => x.level === 'mal')
  const unknown = criteria.filter((x) => x.level === 'sin_dato').length
  const warn = criteria.filter((x) => x.level === 'aviso').length
  let readiness: Readiness
  if (unknown >= 4) readiness = 'datos_insuficientes'
  else if (mal) readiness = 'no_listo'
  else if (p.cnStatus !== 'equilibrado' || p.daysAccumulated < p.minDays) readiness = 'no_listo'
  else if (warn > 0 || unknown > 0) readiness = 'casi'
  else readiness = 'listo'
  return {
    readiness, criteria,
    note: 'Una relación C/N adecuada no garantiza por sí sola un compostaje correcto: también influyen la humedad, el oxígeno, la estructura y el tiempo. Esta valoración es orientativa.',
  }
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
}

/** Consejo para un lote de compost según su última medición (orientativo). */
export function compostAdvice(temperatureC: number | null, moisturePct: number | null): string[] {
  const out: string[] = []
  if (temperatureC != null && temperatureC > 65) out.push('Temperatura > 65 °C: voltea para enfriar y airear.')
  if (temperatureC != null && temperatureC < 40) out.push('Temperatura < 40 °C: si ya pasó la fase caliente está madurando; si no, revisa humedad y relación C/N.')
  if (moisturePct != null && moisturePct < 40) out.push('Humedad < 40 %: riega ligeramente al voltear.')
  if (moisturePct != null && moisturePct > 65) out.push('Humedad > 65 %: añade material seco y voltea.')
  return out
}
