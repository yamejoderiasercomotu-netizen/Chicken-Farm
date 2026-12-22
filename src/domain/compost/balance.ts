/**
 * Balance de masas de carbono y nitrógeno sobre MATERIA SECA.
 * C/N de la mezcla = ΣC / ΣN. Nunca se promedian relaciones C/N individuales ni se mezclan kg húmedos con kg secos.
 */
export interface Material {
  /** Materia seca, % de la masa húmeda (0-100]. */
  dryMatterPct: number
  /** Carbono, % sobre materia seca. */
  carbonPctDM: number
  /** Nitrógeno, % sobre materia seca. */
  nitrogenPctDM: number
}

export interface Portion { wetKg: number; material: Material }

export interface PortionBalance { wetKg: number; dmKg: number; waterKg: number; carbonKg: number; nitrogenKg: number }
export interface MixBalance extends PortionBalance { cn: number | null; moisturePct: number | null }

export function validateMaterial(m: Material): string | null {
  if (!(m.dryMatterPct > 0 && m.dryMatterPct <= 100)) return 'La materia seca debe estar entre 0 y 100 %.'
  if (!(m.carbonPctDM >= 0 && m.carbonPctDM <= 100)) return 'El carbono debe estar entre 0 y 100 % de la materia seca.'
  if (!(m.nitrogenPctDM > 0 && m.nitrogenPctDM <= 100)) return 'El nitrógeno debe ser mayor que 0 y como máximo 100 % de la materia seca.'
  return null
}

export function portionBalance(p: Portion): PortionBalance {
  const dmKg = p.wetKg * (p.material.dryMatterPct / 100)
  return {
    wetKg: p.wetKg, dmKg, waterKg: p.wetKg - dmKg,
    carbonKg: dmKg * (p.material.carbonPctDM / 100),
    nitrogenKg: dmKg * (p.material.nitrogenPctDM / 100),
  }
}

export const cnRatio = (carbonKg: number, nitrogenKg: number): number | null => (nitrogenKg > 0 ? carbonKg / nitrogenKg : null)

export function sumBalances(list: PortionBalance[]): MixBalance {
  const t = list.reduce(
    (a, b) => ({ wetKg: a.wetKg + b.wetKg, dmKg: a.dmKg + b.dmKg, waterKg: a.waterKg + b.waterKg, carbonKg: a.carbonKg + b.carbonKg, nitrogenKg: a.nitrogenKg + b.nitrogenKg }),
    { wetKg: 0, dmKg: 0, waterKg: 0, carbonKg: 0, nitrogenKg: 0 },
  )
  return { ...t, cn: cnRatio(t.carbonKg, t.nitrogenKg), moisturePct: t.wetKg > 0 ? (t.waterKg / t.wetKg) * 100 : null }
}

export const mixBalance = (portions: Portion[]): MixBalance => sumBalances(portions.map(portionBalance))

export type CnStatus = 'exceso_nitrogeno' | 'equilibrado' | 'exceso_carbono' | 'datos_insuficientes'

export const CN_STATUS_LABELS: Record<CnStatus, string> = {
  exceso_nitrogeno: 'Exceso de nitrógeno',
  equilibrado: 'Equilibrado',
  exceso_carbono: 'Exceso de carbono',
  datos_insuficientes: 'Datos insuficientes',
}

export function cnStatus(cn: number | null, range: { min: number; max: number }): CnStatus {
  if (cn == null || !Number.isFinite(cn)) return 'datos_insuficientes'
  if (cn < range.min) return 'exceso_nitrogeno'
  if (cn > range.max) return 'exceso_carbono'
  return 'equilibrado'
}

export type Needed = { ok: true; dmKg: number; wetKg: number } | { ok: false; reason: string }

/**
 * Material carbonoso (p. ej. paja) a añadir para alcanzar el C/N objetivo T:
 *   (C + x·c_s) / (N + x·n_s) = T   →   x = (T·N − C) / (c_s − T·n_s)   [kg de MS]
 * Solo es posible si la propia paja tiene un C/N mayor que T.
 */
export function carbonMaterialNeeded(state: { carbonKg: number; nitrogenKg: number }, target: number, m: Material): Needed {
  const cs = m.carbonPctDM / 100
  const ns = m.nitrogenPctDM / 100
  if (cs - target * ns <= 0) return { ok: false, reason: `El material elegido tiene un C/N de ${(cs / ns).toFixed(1)}, que no supera el objetivo ${target}: no sirve para subir la relación.` }
  const dm = (target * state.nitrogenKg - state.carbonKg) / (cs - target * ns)
  if (dm <= 0) return { ok: true, dmKg: 0, wetKg: 0 }
  return { ok: true, dmKg: dm, wetKg: dm / (m.dryMatterPct / 100) }
}

/**
 * Material rico en nitrógeno (p. ej. deyecciones) a añadir cuando hay exceso de carbono:
 *   x = (C − T·N) / (T·n_m − c_m). Solo posible si el C/N del material es menor que T.
 */
export function nitrogenMaterialNeeded(state: { carbonKg: number; nitrogenKg: number }, target: number, m: Material): Needed {
  const cm = m.carbonPctDM / 100
  const nm = m.nitrogenPctDM / 100
  if (target * nm - cm <= 0) return { ok: false, reason: `El material elegido tiene un C/N de ${(cm / nm).toFixed(1)}, que no es inferior al objetivo ${target}: no sirve para bajar la relación.` }
  const dm = (state.carbonKg - target * state.nitrogenKg) / (target * nm - cm)
  if (dm <= 0) return { ok: true, dmKg: 0, wetKg: 0 }
  return { ok: true, dmKg: dm, wetKg: dm / (m.dryMatterPct / 100) }
}
