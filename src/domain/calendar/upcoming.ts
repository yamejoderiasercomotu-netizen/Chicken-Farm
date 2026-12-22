import { addDays } from '@/lib/dates'
import type { EventCategory } from './generate'

export interface UpcomingEvent {
  id: string; title: string; category: EventCategory; origin: 'manual' | 'calculado'
  status: 'pendiente' | 'completado' | 'pospuesto'; isAlert: boolean; eventDate: string; sourceKey: string | null
}

const open = (e: UpcomingEvent) => e.status !== 'completado'
const byDate = (a: UpcomingEvent, b: UpcomingEvent) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title)

export const isOverdue = (e: UpcomingEvent, today: string) => open(e) && e.eventDate < today

/**
 * Avisos a mostrar: eventos abiertos ya vencidos, y alertas que caen dentro de los próximos `alertDays` días
 * (alertDays = 0 → solo las de hoy).
 */
export function dueAlerts(events: UpcomingEvent[], today: string, alertDays: number) {
  const limit = addDays(today, alertDays)
  const overdue = events.filter((e) => isOverdue(e, today)).sort(byDate)
  const alerts = events.filter((e) => open(e) && e.isAlert && e.eventDate >= today && e.eventDate <= limit).sort(byDate)
  return { overdue, alerts }
}

export type NextKind = 'compra_pienso' | 'compra_paja' | 'revision_cama' | 'mantenimiento'

const matchers: Record<NextKind, (e: UpcomingEvent) => boolean> = {
  compra_pienso: (e) => !!e.sourceKey?.startsWith('feed:buy:'),
  compra_paja: (e) => !!e.sourceKey?.startsWith('litter:strawbuy:'),
  revision_cama: (e) => !!e.sourceKey?.startsWith('litter:review:') || !!e.sourceKey?.startsWith('litter:conditions:'),
  mantenimiento: (e) => e.origin === 'manual' && e.category === 'mantenimiento',
}

/** El evento abierto más próximo de cada tipo (los vencidos cuentan: siguen pendientes). */
export function nextActions(events: UpcomingEvent[]): Record<NextKind, UpcomingEvent | null> {
  const pick = (k: NextKind) => events.filter((e) => open(e) && matchers[k](e)).sort(byDate)[0] ?? null
  return { compra_pienso: pick('compra_pienso'), compra_paja: pick('compra_paja'), revision_cama: pick('revision_cama'), mantenimiento: pick('mantenimiento') }
}
