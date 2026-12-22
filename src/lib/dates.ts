/** Fecha local en formato YYYY-MM-DD (sin desfases por zona horaria). */
export function toISODate(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const parseISODate = (iso: string) => new Date(iso + 'T12:00:00')

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

export const formatDate = (iso: string) =>
  parseISODate(iso).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
