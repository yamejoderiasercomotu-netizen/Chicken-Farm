import type { CalendarEvent } from '@/data/types'
import type { EventCategory, UpcomingEvent } from '@/domain/calendar'

export const CATEGORY_LABEL: Record<EventCategory, string> = {
  alimentacion: 'Alimentación', cama_compost: 'Cama y compost', produccion: 'Producción', mantenimiento: 'Mantenimiento',
}
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as EventCategory[]

export const toUpcoming = (e: CalendarEvent): UpcomingEvent => ({
  id: e.id, title: e.title, category: e.category, origin: e.origin, status: e.status, isAlert: e.is_alert, eventDate: e.event_date, sourceKey: e.source_key,
})

