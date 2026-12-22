import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui'
import {
  completeEvent, createEvent, deleteEvent, getAlertDays, listEvents, postponeEvent, reopenEvent, saveAlertDays, updateEvent,
} from '@/data/repositories'
import { alertDaysSchema, eventFormSchema, type EventForm } from '@/data/schemas'
import type { CalendarEvent } from '@/data/types'
import { dueAlerts, isOverdue, type EventCategory } from '@/domain/calendar'
import { CATEGORIES, CATEGORY_LABEL, toUpcoming } from './calendarShared'
import { addDays, formatDate, toISODate } from '@/lib/dates'

const categoryDot: Record<EventCategory, string> = {
  alimentacion: 'bg-earth-500', cama_compost: 'bg-olive-500', produccion: 'bg-forest-700', mantenimiento: 'bg-warn-500',
}
const categoryChip: Record<EventCategory, string> = {
  alimentacion: 'bg-earth-300/40 text-earth-700', cama_compost: 'bg-olive-100 text-olive-700', produccion: 'bg-forest-700/10 text-forest-700', mantenimiento: 'bg-amber-100 text-warn-500',
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const WEEKDAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

export default function CalendarPage() {
  const qc = useQueryClient()
  const events = useQuery({ queryKey: ['calendar'], queryFn: listEvents })
  const alertDaysQ = useQuery({ queryKey: ['alert-days'], queryFn: getAlertDays })
  const today = toISODate()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState<string | null>(null)
  const [hidden, setHidden] = useState<Set<EventCategory>>(new Set())
  const [showDone, setShowDone] = useState(false)
  const [editing, setEditing] = useState<CalendarEvent | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => qc.invalidateQueries({ queryKey: ['calendar'] })
  const act = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => { setError(null); void refresh() },
    onError: (e: Error) => setError(e.message),
  })

  const all = useMemo(() => events.data ?? [], [events.data])
  const visible = useMemo(
    () => all.filter((e) => !hidden.has(e.category) && (showDone || e.status !== 'completado')),
    [all, hidden, showDone],
  )
  const alertDays = alertDaysQ.data ?? 5
  const due = useMemo(() => dueAlerts(all.map(toUpcoming), today, alertDays), [all, today, alertDays])

  const list = selected
    ? visible.filter((e) => e.event_date === selected)
    : visible.filter((e) => e.status === 'completado' ? e.event_date >= addDays(today, -30) : e.event_date <= addDays(today, 60))

  const [y, m] = month.split('-').map(Number) as [number, number]
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); setSelected(null) }
  const cells = useMemo(() => {
    const first = new Date(y, m - 1, 1)
    const lead = (first.getDay() + 6) % 7
    const count = new Date(y, m, 0).getDate()
    return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  }, [y, m, month])

  if (events.isLoading) return <p className="text-sm text-earth-700">Cargando…</p>

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold text-forest-700">Calendario</h1>
        <Button onClick={() => setEditing('new')}>Nuevo evento</Button>
      </div>
      {(events.error || error) && <Alert tone="alert">{(events.error as Error | null)?.message ?? error}</Alert>}

      {due.overdue.length > 0 && (
        <Alert tone="alert">
          {due.overdue.length === 1 ? 'Tienes 1 tarea vencida' : `Tienes ${due.overdue.length} tareas vencidas`}: {due.overdue.slice(0, 3).map((e) => e.title).join('; ')}{due.overdue.length > 3 ? '…' : ''}
        </Alert>
      )}
      {due.alerts.length > 0 && (
        <Alert tone="warn">
          Avisos para {alertDays === 0 ? 'hoy' : `los próximos ${alertDays} días`}: {due.alerts.map((e) => `${e.title} (${formatDate(e.eventDate)})`).join('; ')}
        </Alert>
      )}

      {editing && (
        <EventFormCard
          key={editing === 'new' ? 'new' : editing.id}
          event={editing === 'new' ? null : editing}
          defaultDate={selected ?? today}
          onCancel={() => setEditing(null)}
          onSave={(f) => act.mutateAsync(() => (editing === 'new' ? createEvent(f) : updateEvent(editing.id, f))).then(() => setEditing(null))}
        />
      )}

      <Card
        title={`${MONTHS[m - 1]![0]!.toUpperCase()}${MONTHS[m - 1]!.slice(1)} ${y}`}
        action={
          <div className="flex gap-1">
            <button aria-label="Mes anterior" onClick={() => shift(-1)} className="rounded-lg p-2 hover:bg-cream-200"><ChevronLeft size={18} /></button>
            <button onClick={() => { setMonth(today.slice(0, 7)); setSelected(null) }} className="rounded-lg px-2 text-sm hover:bg-cream-200">Hoy</button>
            <button aria-label="Mes siguiente" onClick={() => shift(1)} className="rounded-lg p-2 hover:bg-cream-200"><ChevronRight size={18} /></button>
          </div>
        }
      >
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-earth-700">
          {WEEKDAYS.map((w) => <div key={w}>{w}</div>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((d, i) => {
            if (!d) return <div key={`b${i}`} />
            const dayEvents = visible.filter((e) => e.event_date === d)
            const hasOverdue = dayEvents.some((e) => isOverdue(toUpcoming(e), today))
            return (
              <button
                key={d} onClick={() => setSelected(selected === d ? null : d)}
                aria-label={`${formatDate(d)}: ${dayEvents.length} evento${dayEvents.length === 1 ? '' : 's'}`} aria-pressed={selected === d}
                className={clsx('flex min-h-12 flex-col items-center rounded-lg border p-1 text-sm',
                  selected === d ? 'border-olive-700 bg-olive-100' : 'border-transparent hover:bg-cream-200',
                  d === today && 'ring-2 ring-olive-500', hasOverdue && 'bg-orange-50')}
              >
                <span>{Number(d.slice(8))}</span>
                <span className="mt-auto flex flex-wrap justify-center gap-0.5">
                  {dayEvents.slice(0, 4).map((e) => (
                    <span key={e.id} className={clsx('h-1.5 w-1.5 rounded-full', e.status === 'completado' ? 'bg-earth-300' : categoryDot[e.category], e.is_alert && e.status !== 'completado' && 'ring-1 ring-alert-500')} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-earth-700">
          {CATEGORIES.map((c) => <span key={c} className="flex items-center gap-1"><span className={clsx('h-2 w-2 rounded-full', categoryDot[c])} />{CATEGORY_LABEL[c]}</span>)}
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-earth-500 ring-1 ring-alert-500" />Alerta</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-earth-300" />Completado</span>
        </div>
      </Card>

      <Card title={selected ? `Eventos del ${formatDate(selected)}` : 'Agenda (vencidos y próximos 60 días)'} action={selected ? <button className="text-sm text-olive-700 underline" onClick={() => setSelected(null)}>Ver agenda</button> : undefined}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c} aria-pressed={!hidden.has(c)}
              onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(c)) n.delete(c); else n.add(c); return n })}
              className={clsx('rounded-full px-3 py-1 text-xs font-medium', hidden.has(c) ? 'bg-cream-200 text-earth-700 line-through' : categoryChip[c])}
            >{CATEGORY_LABEL[c]}</button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-xs text-earth-700">
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Mostrar completados
          </label>
        </div>
        {list.length === 0 ? (
          <p className="text-sm text-earth-700">{selected ? 'No hay eventos ese día.' : 'No hay eventos pendientes. Los avisos de pienso, cama y compost aparecen aquí cuando hay datos suficientes.'}</p>
        ) : (
          <ul className="divide-y divide-cream-200">
            {list.map((e) => (
              <EventRow
                key={e.id} event={e} today={today} busy={act.isPending}
                onComplete={() => act.mutate(() => completeEvent(e.id))}
                onReopen={() => act.mutate(() => reopenEvent(e.id))}
                onPostpone={(d) => act.mutate(() => postponeEvent(e.id, d))}
                onEdit={() => { setEditing(e); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                onDelete={() => { if (window.confirm(`¿Eliminar «${e.title}»?`)) act.mutate(() => deleteEvent(e.id)) }}
              />
            ))}
          </ul>
        )}
      </Card>

      <AlertDaysCard value={alertDays} onSaved={() => qc.invalidateQueries({ queryKey: ['alert-days'] })} />
      <p className="text-xs text-earth-700">
        Los eventos «Calculado» se generan a partir de tus datos (existencias, cama, compost, producción) y se recolocan solos cuando esos datos cambian: son estimaciones.
        Si completas o pospones uno, el sistema respeta tu decisión hasta que empiece un nuevo ciclo (por ejemplo, una nueva compra de pienso).
      </p>
    </div>
  )
}

function EventRow({ event: e, today, busy, onComplete, onReopen, onPostpone, onEdit, onDelete }: {
  event: CalendarEvent; today: string; busy: boolean
  onComplete: () => void; onReopen: () => void; onPostpone: (date: string) => void; onEdit: () => void; onDelete: () => void
}) {
  const [postponing, setPostponing] = useState(false)
  const [custom, setCustom] = useState('')
  const overdue = isOverdue(toUpcoming(e), today)
  const done = e.status === 'completado'
  const base = e.event_date > today ? e.event_date : today
  return (
    <li className={clsx('py-3', done && 'opacity-60')}>
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', categoryChip[e.category])}>{CATEGORY_LABEL[e.category]}</span>
        <span className="rounded-full border border-cream-200 px-2 py-0.5 text-xs text-earth-700">{e.origin === 'manual' ? 'Manual' : 'Calculado'}</span>
        {e.is_alert && !done && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-alert-500">Alerta</span>}
        {overdue && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-alert-500">Vencido</span>}
        {e.status === 'pospuesto' && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-warn-500">Pospuesto{e.postponed_from ? ` (era el ${formatDate(e.postponed_from)})` : ''}</span>}
        {done && <span className="rounded-full bg-olive-100 px-2 py-0.5 text-xs text-olive-700">Completado</span>}
        {e.recurrence_days && <span className="rounded-full border border-cream-200 px-2 py-0.5 text-xs text-earth-700">Cada {e.recurrence_days} d</span>}
      </div>
      <p className={clsx('mt-1 font-medium', done && 'line-through')}>{e.title}</p>
      <p className={clsx('text-xs', overdue ? 'text-alert-500' : 'text-earth-700')}>{formatDate(e.event_date)}</p>
      {e.description && <p className="mt-1 text-sm text-earth-700">{e.description}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {done ? (
          <Button variant="secondary" disabled={busy} onClick={onReopen}>Reabrir</Button>
        ) : (
          <>
            <Button disabled={busy} onClick={onComplete}>Completar</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setPostponing((p) => !p)} aria-expanded={postponing}>Posponer</Button>
          </>
        )}
        {e.origin === 'manual' && <Button variant="secondary" disabled={busy} onClick={onEdit}>Editar</Button>}
        {e.origin === 'manual' && <Button variant="danger" disabled={busy} onClick={onDelete}>Eliminar</Button>}
      </div>
      {postponing && !done && (
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-cream-100 p-2">
          {[1, 3, 7].map((n) => <Button key={n} variant="secondary" disabled={busy} onClick={() => { onPostpone(addDays(base, n)); setPostponing(false) }}>+{n} día{n > 1 ? 's' : ''}</Button>)}
          <label className="text-xs text-earth-700">Otra fecha
            <Input type="date" min={today} value={custom} onChange={(ev) => setCustom(ev.target.value)} />
          </label>
          <Button disabled={busy || !custom || custom < today} onClick={() => { onPostpone(custom); setPostponing(false) }}>Aplicar</Button>
        </div>
      )}
    </li>
  )
}

function EventFormCard({ event, defaultDate, onSave, onCancel }: { event: CalendarEvent | null; defaultDate: string; onSave: (f: EventForm) => Promise<unknown>; onCancel: () => void }) {
  const [saveError, setSaveError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<EventForm>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      title: event?.title ?? '', category: event?.category ?? 'mantenimiento', event_date: event?.event_date ?? defaultDate,
      description: event?.description ?? '', is_alert: event?.is_alert ?? false, recurrence_days: event?.recurrence_days ?? null,
    },
  })
  return (
    <Card title={event ? 'Editar evento' : 'Nuevo evento'}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSubmit((f) => onSave(f).catch((e: Error) => setSaveError(e.message)))} noValidate>
        <div className="sm:col-span-2"><Field label="Título" error={errors.title?.message}><Input {...register('title')} /></Field></div>
        <Field label="Categoría" error={errors.category?.message}>
          <Select {...register('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</Select>
        </Field>
        <Field label="Fecha" error={errors.event_date?.message}><Input type="date" {...register('event_date')} /></Field>
        <Field label="Repetir cada (días)" hint="Déjalo vacío si no se repite. Al completarla se crea la siguiente." error={errors.recurrence_days?.message}>
          <Input type="number" min={1} {...register('recurrence_days', { setValueAs: (v: string) => (v === '' || v == null ? null : Number(v)) })} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" {...register('is_alert')} /> Marcar como alerta</label>
        <div className="sm:col-span-2"><Field label="Notas (opcional)" error={errors.description?.message}><Textarea {...register('description')} /></Field></div>
        {saveError && <div className="sm:col-span-2"><Alert tone="alert">{saveError}</Alert></div>}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={isSubmitting}>Guardar</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
        </div>
      </form>
    </Card>
  )
}

function AlertDaysCard({ value, onSaved }: { value: number; onSaved: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'info' | 'alert'; text: string } | null>(null)
  const shown = text ?? String(value)
  const save = async () => {
    const parsed = alertDaysSchema.safeParse(shown === '' ? NaN : Number(shown))
    if (!parsed.success) { setMsg({ tone: 'alert', text: parsed.error.issues[0]?.message ?? 'Valor no válido' }); return }
    try { await saveAlertDays(parsed.data); setMsg({ tone: 'info', text: 'Guardado.' }); setText(null); onSaved() } catch (e) { setMsg({ tone: 'alert', text: (e as Error).message }) }
  }
  return (
    <Card title="Avisos">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Avisar de las alertas con antelación (días)" hint={`Ahora: ${value} días. Las tareas vencidas se avisan siempre.`}>
          <Input type="number" min={0} max={60} value={shown} onChange={(e) => setText(e.target.value)} className="w-32" />
        </Field>
        <Button variant="secondary" onClick={save}>Guardar</Button>
      </div>
      {msg && <div className="mt-2"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
    </Card>
  )
}
