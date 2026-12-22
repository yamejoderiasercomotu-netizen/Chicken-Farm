import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Card, Stat } from '@/components/ui'
import { getAlertDays, listEvents } from '@/data/repositories'
import { dueAlerts, nextActions, type NextKind } from '@/domain/calendar'
import { daysSince, getLastBackup } from '@/features/backup/lastBackup'
import { toUpcoming } from '@/features/calendar/calendarShared'
import { buildDailySeries, layingHens, summarize } from '@/domain/eggs'
import { addDays, formatDate, toISODate } from '@/lib/dates'
import { fmtNumber, fmtPercent } from '@/lib/format'
import { useFarmData } from '@/features/farm/useFarmData'
import ProductionChart from '@/features/eggs/ProductionChart'
import { useFeedData } from '@/features/feed/useFeedData'

export default function DashboardPage() {
  const { flocks, eggs, flockInputs, latitude, isLoading, error } = useFarmData()
  const feed = useFeedData(flocks)
  const today = toISODate()

  const eggInputs = useMemo(
    () => eggs.map((e) => ({ groupId: e.group_id, date: e.collection_date, collected: e.collected, broken: e.broken, defective: e.defective })),
    [eggs],
  )
  const points = useMemo(() => buildDailySeries(flockInputs, eggInputs, addDays(today, -29), today, latitude), [flockInputs, eggInputs, latitude, today])

  if (isLoading || feed.isLoading) return <p className="text-sm text-earth-700">Cargando…</p>

  const totalHens = flocks.reduce((s, f) => s + f.hen_count, 0)
  const layers = flocks.filter((f) => f.status === 'produccion').reduce((s, f) => s + layingHens(f.hen_count, f.unproductive_count), 0)
  const todayPoint = points[points.length - 1]
  const expectedToday = todayPoint?.expected ?? null
  const s = summarize(points)
  const expectedRate = expectedToday != null && layers > 0 ? expectedToday / layers : null
  const noData = flocks.filter((f) => f.status === 'produccion' && !f.birth_date && f.laying_rate_manual == null)
  const missing = points.filter((p) => p.collected == null).length

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Resumen</h1>
      {error && <Alert tone="alert">{error.message}</Alert>}

      {flocks.length === 0 ? (
        <Card>
          <p className="text-sm">Empieza creando tu primer lote en <Link to="/gallinas" className="text-olive-700 underline">Gallinas</Link>.</p>
        </Card>
      ) : (
        <>
          {(() => { const d = daysSince(getLastBackup(), today); return d == null || d > 14 ? (
            <Alert tone="warn">{d == null ? 'Aún no has hecho ninguna copia de seguridad.' : `Tu última copia de seguridad es de hace ${d} días.`} Tus datos solo están en este dispositivo. <Link to="/copia" className="underline">Hacer copia</Link></Alert>
          ) : null })()}
          {noData.length > 0 && (
            <Alert tone="warn">
              {noData.map((f) => f.name).join(', ')}: faltan la fecha de nacimiento o una tasa manual, por lo que no se puede estimar la producción.
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Gallinas" value={totalHens} hint={layers !== totalHens ? `${layers} ponedoras ahora` : `${flocks.length} lote${flocks.length > 1 ? 's' : ''}`} />
            <Stat label="Huevos hoy" value={todayPoint?.collected != null ? todayPoint.collected : '—'} hint={todayPoint?.collected == null ? 'Sin registro hoy' : 'Recogidos'} tone={todayPoint?.collected == null ? 'warn' : 'default'} />
            <Stat label="Producción diaria estimada" value={expectedToday != null ? fmtNumber(expectedToday) : '—'} hint={expectedToday != null ? 'Estimación del modelo' : 'Datos insuficientes'} />
            <Stat label="Porcentaje de puesta" value={s.realRate != null ? fmtPercent(s.realRate) : '—'}
              hint={expectedRate != null ? `Real (30 d) · estimado hoy ${fmtPercent(expectedRate)}` : 'Real, últimos 30 días'} />
          </div>

          <FeedSummary feed={feed} />

          <UpcomingActions today={today} />

          <Card title="Huevos previstos frente a recogidos (30 días)">
            <ProductionChart points={points} granularity="day" />
            <p className="mt-2 text-xs text-earth-700">
              {s.recordedDays} días con registro, {missing} sin registro (no cuentan como cero).
              {s.difference != null && s.expected != null && <> Diferencia real − previsto: <strong>{s.difference > 0 ? '+' : ''}{fmtNumber(s.difference, 0)}</strong> huevos sobre {fmtNumber(s.expected, 0)} previstos.</>}
            </p>
          </Card>

          {todayPoint?.collected == null && (
            <Alert>Aún no has registrado la recogida de hoy ({formatDate(today)}). <Link to="/huevos" className="underline">Registrarla</Link></Alert>
          )}
        </>
      )}
    </div>
  )
}

function FeedSummary({ feed }: { feed: ReturnType<typeof useFeedData> }) {
  if (feed.types.length === 0) {
    return <Alert>Aún no has configurado el pienso. <Link to="/pienso" className="underline">Configurarlo</Link> para ver existencias y avisos de compra.</Alert>
  }
  const withPlan = feed.perType.filter((p) => p.hasConsumptionPlan)
  const stock = feed.perType.reduce((s, p) => s + p.stock, 0)
  const daily = withPlan.reduce((s, p) => s + p.dailyKg, 0)
  const soonest = withPlan.map((p) => p.forecast).filter((f) => f != null).sort((a, b) => a.days - b.days)[0]
  const alerts = feed.perType.flatMap((p) => p.alerts.map((a) => ({ ...a, name: p.type.name })))
  return (
    <>
      {alerts.map((a) => (
        <Alert key={a.name + a.code + a.message} tone={a.severity === 'critica' ? 'alert' : 'warn'}>
          {feed.types.length > 1 ? `${a.name}: ` : ''}{a.message} <Link to="/pienso" className="underline">Ver pienso</Link>
        </Alert>
      ))}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Consumo diario de pienso" value={withPlan.length ? `${fmtNumber(daily, 2)} kg` : '—'} hint={withPlan.length ? 'Previsto según la configuración' : 'Sin lotes configurados'} />
        <Stat label="Pienso disponible" value={`${fmtNumber(stock, 1)} kg`} tone={stock <= 0 ? 'alert' : 'default'} />
        <Stat label="Días restantes de pienso" value={soonest ? fmtNumber(soonest.days, 1) : '—'} hint={soonest ? `Se agota el ${formatDate(soonest.depletionDate)}` : 'Sin consumo previsto'} tone={soonest && soonest.buyOverdue ? 'warn' : 'default'} />
      </div>
    </>
  )
}

const NEXT_LABEL: Record<NextKind, string> = {
  compra_pienso: 'Próxima compra de pienso', compra_paja: 'Próxima compra de paja', revision_cama: 'Próxima revisión de la cama', mantenimiento: 'Próximo mantenimiento',
}

function UpcomingActions({ today }: { today: string }) {
  const events = useQuery({ queryKey: ['calendar'], queryFn: listEvents })
  const alertDaysQ = useQuery({ queryKey: ['alert-days'], queryFn: getAlertDays })
  const upcoming = useMemo(() => (events.data ?? []).map(toUpcoming), [events.data])
  if (events.isLoading) return null
  if (events.error) return <Alert tone="alert">No se pudo cargar el calendario: {(events.error as Error).message}</Alert>
  const { overdue, alerts } = dueAlerts(upcoming, today, alertDaysQ.data ?? 5)
  const next = nextActions(upcoming)
  const rows = (Object.keys(NEXT_LABEL) as NextKind[]).filter((k) => next[k])
  return (
    <>
      {overdue.length > 0 && (
        <Alert tone="alert">
          {overdue.length === 1 ? '1 tarea vencida' : `${overdue.length} tareas vencidas`}: {overdue.slice(0, 2).map((e) => e.title).join('; ')}{overdue.length > 2 ? '…' : ''} <Link to="/calendario" className="underline">Ver calendario</Link>
        </Alert>
      )}
      {alerts.map((e) => (
        <Alert key={e.id} tone="warn">{e.title} — {formatDate(e.eventDate)}. <Link to="/calendario" className="underline">Ver calendario</Link></Alert>
      ))}
      <Card title="Próximas acciones" action={<Link to="/calendario" className="text-sm text-olive-700 underline">Calendario</Link>}>
        {rows.length === 0 ? (
          <p className="text-sm text-earth-700">Aún no hay acciones previstas. Aparecerán cuando haya datos de pienso, cama o tareas de mantenimiento.</p>
        ) : (
          <dl className="grid gap-2 sm:grid-cols-2">
            {rows.map((k) => (
              <div key={k} className="rounded-xl bg-cream-100 p-3">
                <dt className="text-xs font-medium uppercase tracking-wide text-earth-700">{NEXT_LABEL[k]}</dt>
                <dd className="mt-1 text-sm font-medium">{formatDate(next[k]!.eventDate)}{next[k]!.eventDate < today ? ' (vencida)' : ''}</dd>
                <dd className="text-xs text-earth-700">{next[k]!.title}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>
    </>
  )
}
