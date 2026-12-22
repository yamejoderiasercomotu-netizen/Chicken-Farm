import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'
import { applySyncPlan, listEvents } from '@/data/repositories'
import { generateEvents, isPlanEmpty, planSync, type ExistingEvent } from '@/domain/calendar'
import { useCalendarInputs } from './useCalendarInputs'

/** Mantiene los eventos calculados al día cuando cambian los datos. No pinta nada. */
export default function CalendarSync() {
  const qc = useQueryClient()
  const { inputs, ready } = useCalendarInputs()
  const events = useQuery({ queryKey: ['calendar'], queryFn: listEvents })
  const lastTried = useRef<string>('')

  const plan = useMemo(() => {
    if (!ready || !inputs || !events.data) return null
    const existing: ExistingEvent[] = events.data.map((e) => ({
      id: e.id, sourceKey: e.source_key, origin: e.origin, status: e.status, title: e.title, description: e.description,
      category: e.category, eventDate: e.event_date, isAlert: e.is_alert,
    }))
    return planSync(existing, generateEvents(inputs))
  }, [ready, inputs, events.data])

  useEffect(() => {
    if (!plan || isPlanEmpty(plan)) return
    // Si el mismo plan ya falló, no se reintenta en bucle: se reintenta cuando cambien los datos.
    const key = JSON.stringify(plan)
    if (key === lastTried.current) return
    lastTried.current = key
    applySyncPlan(plan)
      .then(() => qc.invalidateQueries({ queryKey: ['calendar'] }))
      .catch((e) => console.error('No se pudo sincronizar el calendario', e))
  }, [plan, qc])

  return null
}
