import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert, Button, Card, Field, Input, Select, Stat, Textarea } from '@/components/ui'
import { deleteEgg, saveEgg } from '@/data/repositories'
import { eggFormSchema, type EggForm } from '@/data/schemas'
import { buildDailySeries, summarize } from '@/domain/eggs'
import { addDays, formatDate, toISODate } from '@/lib/dates'
import { downloadCsv, downloadExcel, type Row } from '@/lib/export'
import { fmtNumber, fmtPercent } from '@/lib/format'
import { useFarmData } from '@/features/farm/useFarmData'
import ProductionChart, { type Granularity } from './ProductionChart'

const blank = (date: string): EggForm => ({ collection_date: date, collected: 0, broken: 0, defective: 0, for_consumption: 0, for_sale: 0, notes: '' })
const RANGE_DAYS: Record<Granularity, number> = { day: 30, week: 84, month: 365 }

export default function EggsPage() {
  const { flocks, eggs, flockInputs, latitude, isLoading, error } = useFarmData()
  const qc = useQueryClient()
  const [groupId, setGroupId] = useState<string>('')
  const [granularity, setGranularity] = useState<Granularity>('day')
  const activeGroup = groupId || flocks[0]?.id || ''
  const today = toISODate()

  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<EggForm>({
    resolver: zodResolver(eggFormSchema), defaultValues: blank(today),
  })
  const date = watch('collection_date')
  const existing = eggs.find((e) => e.group_id === activeGroup && e.collection_date === date)

  // Al elegir una fecha con registro previo se carga para editarlo (así no se duplican registros diarios).
  useEffect(() => {
    if (existing) {
      reset({
        collection_date: existing.collection_date, collected: existing.collected, broken: existing.broken, defective: existing.defective,
        for_consumption: existing.for_consumption, for_sale: existing.for_sale, notes: existing.notes ?? '',
      })
    } else if (date) {
      reset(blank(date))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id, activeGroup, date])

  const save = useMutation({
    mutationFn: (v: EggForm) => saveEgg(activeGroup, v, existing?.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['eggs'] }),
  })
  const del = useMutation({ mutationFn: (id: string) => deleteEgg(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['eggs'] }) })

  const eggInputs = useMemo(
    () => eggs.map((e) => ({ groupId: e.group_id, date: e.collection_date, collected: e.collected, broken: e.broken, defective: e.defective })),
    [eggs],
  )
  const points = useMemo(
    () => buildDailySeries(flockInputs, eggInputs, addDays(today, -RANGE_DAYS[granularity] + 1), today, latitude),
    [flockInputs, eggInputs, granularity, latitude, today],
  )
  const last30 = useMemo(() => buildDailySeries(flockInputs, eggInputs, addDays(today, -29), today, latitude), [flockInputs, eggInputs, latitude, today])
  const s = summarize(last30)
  const missing = last30.filter((p) => p.collected == null).map((p) => p.date)

  const flockName = (id: string) => flocks.find((f) => f.id === id)?.name ?? ''
  const exportRows = (): Row[] =>
    eggs.slice().sort((a, b) => a.collection_date.localeCompare(b.collection_date)).map((e) => ({
      Fecha: e.collection_date, Lote: flockName(e.group_id), Recogidos: e.collected, Rotos: e.broken, Defectuosos: e.defective,
      Aprovechables: Math.max(0, e.collected - e.broken - e.defective), Consumo: e.for_consumption, Venta: e.for_sale, Observaciones: e.notes,
    }))

  if (isLoading) return <p className="text-sm text-earth-700">Cargando…</p>
  if (flocks.length === 0) {
    return <div className="mx-auto max-w-3xl"><Alert tone="warn">Primero crea un lote en la sección Gallinas para poder registrar huevos.</Alert></div>
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Huevos</h1>
      {error && <Alert tone="alert">{error.message}</Alert>}

      <Card title={existing ? `Editar recogida del ${formatDate(date)}` : 'Registrar recogida'}>
        <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
          {flocks.length > 1 && (
            <Field label="Lote"><Select value={activeGroup} onChange={(e) => setGroupId(e.target.value)}>{flocks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
          )}
          <Field label="Fecha" error={errors.collection_date?.message}><Input type="date" max={today} {...register('collection_date')} /></Field>
          <Field label="Recogidos" error={errors.collected?.message}><Input type="number" inputMode="numeric" min={0} {...register('collected', { valueAsNumber: true })} /></Field>
          <Field label="Rotos" error={errors.broken?.message}><Input type="number" inputMode="numeric" min={0} {...register('broken', { valueAsNumber: true })} /></Field>
          <Field label="Defectuosos" error={errors.defective?.message}><Input type="number" inputMode="numeric" min={0} {...register('defective', { valueAsNumber: true })} /></Field>
          <Field label="Para consumo" error={errors.for_consumption?.message}><Input type="number" inputMode="numeric" min={0} {...register('for_consumption', { valueAsNumber: true })} /></Field>
          <Field label="Para venta" error={errors.for_sale?.message}><Input type="number" inputMode="numeric" min={0} {...register('for_sale', { valueAsNumber: true })} /></Field>
          <div className="col-span-2 sm:col-span-3"><Field label="Observaciones"><Textarea {...register('notes')} /></Field></div>
          {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
          {save.isSuccess && !save.isPending && <div className="col-span-2 sm:col-span-3"><Alert>Guardado.</Alert></div>}
          <div className="col-span-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>{existing ? 'Actualizar' : 'Guardar'}</Button></div>
        </form>
        <p className="mt-2 text-xs text-earth-700">Un día sin registro no se cuenta como cero: si hoy no hubo huevos, guarda 0 explícitamente.</p>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Media diaria (30 d)" value={s.recordedDays ? fmtNumber(s.collected / s.recordedDays) : '—'} hint={`${s.recordedDays} días con registro`} />
        <Stat label="Media semanal" value={s.recordedDays ? fmtNumber((s.collected / s.recordedDays) * 7) : '—'} hint="Proyección de la media diaria" />
        <Stat label="Puesta real" value={s.realRate != null ? fmtPercent(s.realRate) : '—'} hint="Solo días con registro" />
        <Stat label="Real − previsto" value={s.difference != null ? `${s.difference > 0 ? '+' : ''}${fmtNumber(s.difference, 0)}` : '—'} hint={s.expected != null ? `Previsto: ${fmtNumber(s.expected, 0)} huevos` : 'Sin datos para prever'} tone={s.difference != null && s.expected && s.difference < -0.15 * s.expected ? 'warn' : 'default'} />
      </div>

      <Card title="Previstos frente a recogidos"
        action={<div role="group" aria-label="Periodo" className="flex gap-1">
          {(['day', 'week', 'month'] as const).map((g) => (
            <Button key={g} variant={granularity === g ? 'primary' : 'secondary'} className="min-h-8 px-3" onClick={() => setGranularity(g)}>
              {g === 'day' ? 'Diario' : g === 'week' ? 'Semanal' : 'Mensual'}
            </Button>
          ))}
        </div>}>
        <ProductionChart points={points} granularity={granularity} />
        <p className="mt-2 text-xs text-earth-700">Los días sin registro aparecen como huecos y no se incluyen en las comparaciones.</p>
      </Card>

      {missing.length > 0 && (
        <Alert tone="warn">
          {missing.length} de los últimos 30 días no tienen registro{missing.length <= 5 ? `: ${missing.map(formatDate).join(', ')}` : ''}.
        </Alert>
      )}

      <Card title="Historial" action={eggs.length > 0 && (
        <div className="flex gap-2">
          <Button variant="secondary" className="min-h-8" onClick={() => downloadCsv(exportRows(), 'huevos.csv')}>CSV</Button>
          <Button variant="secondary" className="min-h-8" onClick={() => downloadExcel(exportRows(), 'huevos.xlsx', 'Huevos')}>Excel</Button>
        </div>
      )}>
        {eggs.length === 0 ? <p className="text-sm text-earth-700">Aún no hay recogidas registradas.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs text-earth-700"><th className="py-1">Fecha</th>{flocks.length > 1 && <th>Lote</th>}<th>Recog.</th><th>Rotos</th><th>Defect.</th><th>Aprov.</th><th /></tr></thead>
              <tbody>
                {eggs.slice(0, 60).map((e) => (
                  <tr key={e.id} className="border-t border-cream-200">
                    <td className="py-1">{formatDate(e.collection_date)}</td>{flocks.length > 1 && <td>{flockName(e.group_id)}</td>}
                    <td>{e.collected}</td><td>{e.broken}</td><td>{e.defective}</td><td>{Math.max(0, e.collected - e.broken - e.defective)}</td>
                    <td className="space-x-2 whitespace-nowrap text-right">
                      <button className="text-olive-700 underline" onClick={() => { setGroupId(e.group_id); reset(blank(e.collection_date)); setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0) }}>Editar</button>
                      <button className="text-alert-500 underline" disabled={del.isPending}
                        onClick={() => { if (confirm(`¿Eliminar el registro del ${formatDate(e.collection_date)}?`)) del.mutate(e.id) }}>Eliminar</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {eggs.length > 60 && <p className="mt-2 text-xs text-earth-700">Se muestran los 60 más recientes; la exportación incluye todos.</p>}
          </div>
        )}
        {del.error && <div className="mt-2"><Alert tone="alert">{(del.error as Error).message}</Alert></div>}
      </Card>
    </div>
  )
}
