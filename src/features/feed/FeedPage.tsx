import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert, Button, Card, Field, Input, Select, Stat, Textarea } from '@/components/ui'
import {
  createFeedType, deleteFeedType, recordAdjustment, recordConsumption, recordPurchase, removeConsumption,
  saveFeedConfig, saveFeedSettings, voidPurchase,
} from '@/data/repositories'
import {
  adjustmentSchema, consumptionSchema, feedConfigSchema, feedSettingsSchema, feedTypeSchema, purchaseSchema,
  type AdjustmentForm, type ConsumptionForm, type FeedConfigForm, type FeedSettingsForm, type FeedTypeForm, type PurchaseForm,
} from '@/data/schemas'
import type { Flock } from '@/data/types'
import { feedProjection, intakeStatus, recommendedIntake, weightedPricePerKg } from '@/domain/feed'
import { ageInWeeks } from '@/domain/eggs'
import { formatDate, parseISODate, toISODate } from '@/lib/dates'
import { downloadCsv, downloadExcel, type Row } from '@/lib/export'
import { fmtNumber } from '@/lib/format'
import { useFarmData } from '@/features/farm/useFarmData'
import { useFeedData } from './useFeedData'
import CostSection from './CostSection'

const birdLabels = { ponedoras: 'Ponedoras', recria: 'Recría', pollitas: 'Pollitas' }
const moveLabels = { compra: 'Compra', consumo: 'Consumo', ajuste: 'Ajuste', perdida: 'Pérdida' }
const eur = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })

export default function FeedPage() {
  const { flocks, eggs, isLoading: farmLoading, error: farmError } = useFarmData()
  const feed = useFeedData(flocks)
  const qc = useQueryClient()
  const [typeId, setTypeId] = useState('')
  const sel = feed.perType.find((p) => p.type.id === (typeId || feed.types[0]?.id))

  if (farmLoading || feed.isLoading) return <p className="text-sm text-earth-700">Cargando…</p>
  const err = farmError ?? feed.error

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Pienso</h1>
      {err && <Alert tone="alert">{err.message}</Alert>}
      <FeedTypesCard types={feed.types} onChange={() => qc.invalidateQueries()} />

      {feed.types.length === 0 ? (
        <Alert tone="warn">Crea primero un tipo de pienso para poder registrar compras y consumos.</Alert>
      ) : (
        <>
          {feed.types.length > 1 && (
            <Field label="Pienso"><Select value={sel?.type.id} onChange={(e) => setTypeId(e.target.value)}>{feed.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          )}
          {sel && <StatusSection sel={sel} settings={feed.settings} />}
          <ConfigSection flocks={flocks} types={feed.types} />
          <ConsumptionSection flocks={flocks} types={feed.types} consumption={feed.consumption} defaultTypeId={sel?.type.id} />
          <PurchaseSection types={feed.types} purchases={feed.purchases} defaultTypeId={sel?.type.id} />
          <AdjustmentSection types={feed.types} defaultTypeId={sel?.type.id} />
          <CostSection purchases={feed.purchases} movements={feed.movements} consumption={feed.consumption} eggs={eggs} />
          <MovementsSection feed={feed} />
          <SettingsSection settings={feed.settings} />
        </>
      )}
    </div>
  )
}

type Feed = ReturnType<typeof useFeedData>

function StatusSection({ sel, settings }: { sel: Feed['perType'][number]; settings: Feed['settings'] }) {
  const f = sel.forecast
  return (
    <>
      {sel.alerts.map((a) => <Alert key={a.code + a.message} tone={a.severity === 'critica' ? 'alert' : 'warn'}>{a.message}</Alert>)}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Disponible" value={`${fmtNumber(sel.stock, 1)} kg`} tone={sel.stock <= 0 ? 'alert' : 'default'} />
        <Stat label="Consumo diario previsto" value={sel.hasConsumptionPlan ? `${fmtNumber(sel.dailyKg, 2)} kg` : '—'} hint={sel.hasConsumptionPlan ? undefined : 'Configura un lote con este pienso'} />
        <Stat label="Días restantes" value={f ? fmtNumber(f.days, 1) : '—'} hint={f ? `Se agota el ${formatDate(f.depletionDate)}` : undefined} tone={f && f.days <= settings.feed_margin_days ? 'warn' : 'default'} />
        <Stat label="Comprar" value={f ? (f.buyOverdue ? 'Ya' : formatDate(f.buyDate)) : '—'}
          hint={sel.recommendedKg != null ? `Recomendado: ${fmtNumber(sel.recommendedKg, 0)} kg (${settings.feed_cover_days} d de cobertura)` : undefined} tone={f?.buyOverdue ? 'warn' : 'default'} />
      </div>
    </>
  )
}

function ConfigSection({ flocks, types }: { flocks: Flock[]; types: Feed['types'] }) {
  if (flocks.length === 0) return <Alert tone="warn">Crea un lote en Gallinas para configurar su consumo.</Alert>
  return (
    <Card title="Consumo por lote">
      <div className="space-y-4">
        {flocks.map((f) => <ConfigForm key={f.id} flock={f} types={types} />)}
      </div>
    </Card>
  )
}

function ConfigForm({ flock, types }: { flock: Flock; types: Feed['types'] }) {
  const qc = useQueryClient()
  const ageW = flock.birth_date ? ageInWeeks(parseISODate(flock.birth_date), new Date()) : null
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<FeedConfigForm>({
    resolver: zodResolver(feedConfigSchema),
    defaultValues: {
      bird_type: flock.bird_type, feed_type_id: flock.feed_type_id ?? '',
      feed_grams_per_hen: flock.feed_grams_per_hen ?? 115, feed_min_grams: flock.feed_min_grams ?? 100, feed_max_grams: flock.feed_max_grams ?? 130,
    },
  })
  const save = useMutation({ mutationFn: (v: FeedConfigForm) => saveFeedConfig(flock.id, v), onSuccess: () => qc.invalidateQueries() })
  const bird = watch('bird_type')
  const g = watch('feed_grams_per_hen')
  const min = watch('feed_min_grams')
  const max = watch('feed_max_grams')
  const rec = recommendedIntake(bird, ageW)
  const proj = Number.isFinite(g) && g > 0 ? feedProjection(flock.hen_count, g) : null
  const status = Number.isFinite(g) && Number.isFinite(min) && Number.isFinite(max) ? intakeStatus(g, { min, max }) : null

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} className="rounded-xl bg-cream-100 p-3" noValidate>
      <div className="mb-2 font-medium text-forest-700">{flock.name} · {flock.hen_count} gallinas</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Tipo de ave"><Select {...register('bird_type')}>{Object.entries(birdLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Pienso que consume"><Select {...register('feed_type_id')}><option value="">Sin asignar</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Consumo (g/gallina/día)" error={errors.feed_grams_per_hen?.message}><Input type="number" step="1" {...register('feed_grams_per_hen', { valueAsNumber: true })} /></Field>
        <Field label="Mínimo recomendado (g)" error={errors.feed_min_grams?.message}><Input type="number" step="1" {...register('feed_min_grams', { valueAsNumber: true })} /></Field>
        <Field label="Máximo recomendado (g)" error={errors.feed_max_grams?.message}><Input type="number" step="1" {...register('feed_max_grams', { valueAsNumber: true })} /></Field>
        <div className="flex items-end">
          <Button type="button" variant="secondary" onClick={() => {
            setValue('feed_grams_per_hen', Math.round(rec.typical)); setValue('feed_min_grams', Math.round(rec.min)); setValue('feed_max_grams', Math.round(rec.max))
          }}>Usar valores orientativos</Button>
        </div>
      </div>
      <p className="mt-2 text-xs text-earth-700">
        Orientativo para {birdLabels[bird].toLowerCase()}{ageW != null ? ` de ${fmtNumber(ageW, 0)} semanas` : ''}: ≈ {Math.round(rec.typical)} g ({Math.round(rec.min)}–{Math.round(rec.max)} g). Es una estimación editable; depende de la estirpe, la temperatura y la energía del pienso.
      </p>
      {status && status !== 'normal' && <div className="mt-2"><Alert tone="warn">El consumo introducido está {status === 'bajo' ? 'por debajo' : 'por encima'} del rango configurado.</Alert></div>}
      {proj && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <Mini l="Diario" v={`${fmtNumber(proj.daily, 2)} kg`} /><Mini l="Semanal" v={`${fmtNumber(proj.weekly, 1)} kg`} />
          <Mini l="Mensual" v={`${fmtNumber(proj.monthly, 1)} kg`} /><Mini l="Anual" v={`${fmtNumber(proj.annual, 0)} kg`} />
        </dl>
      )}
      {save.error && <div className="mt-2"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
      <div className="mt-3"><Button type="submit" disabled={save.isPending}>Guardar configuración</Button></div>
    </form>
  )
}
const Mini = ({ l, v }: { l: string; v: string }) => <div><dt className="text-xs text-earth-700">{l}</dt><dd className="font-semibold">{v}</dd></div>

function FeedTypesCard({ types, onChange }: { types: Feed['types']; onChange: () => void }) {
  const { register, handleSubmit, reset, formState: { errors } } = useForm<FeedTypeForm>({ resolver: zodResolver(feedTypeSchema), defaultValues: { name: '', notes: '' } })
  const add = useMutation({ mutationFn: createFeedType, onSuccess: () => { reset(); onChange() } })
  const del = useMutation({ mutationFn: deleteFeedType, onSuccess: onChange })
  return (
    <Card title="Tipos de pienso">
      <form onSubmit={handleSubmit((v) => add.mutate(v))} className="flex items-start gap-2" noValidate>
        <div className="flex-1"><Field label="Nuevo pienso" error={errors.name?.message}><Input placeholder="Ej.: Pienso ponedoras 17 % PB" {...register('name')} /></Field></div>
        <Button type="submit" className="mt-6" disabled={add.isPending}>Añadir</Button>
      </form>
      {types.length > 0 && (
        <ul className="mt-3 divide-y divide-cream-200 text-sm">
          {types.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-1.5">
              <span>{t.name}</span>
              <button className="text-alert-500 underline" onClick={() => { if (confirm(`¿Eliminar "${t.name}"? Solo es posible si no tiene compras ni movimientos.`)) del.mutate(t.id) }}>Eliminar</button>
            </li>
          ))}
        </ul>
      )}
      {(add.error || del.error) && <div className="mt-2"><Alert tone="alert">{((add.error ?? del.error) as Error).message}</Alert></div>}
    </Card>
  )
}

function ConsumptionSection({ flocks, types, consumption, defaultTypeId }: { flocks: Flock[]; types: Feed['types']; consumption: Feed['consumption']; defaultTypeId?: string }) {
  const qc = useQueryClient()
  const first = flocks.find((f) => f.feed_type_id) ?? flocks[0]
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<ConsumptionForm>({
    resolver: zodResolver(consumptionSchema),
    defaultValues: { group_id: first?.id ?? '', feed_type_id: first?.feed_type_id ?? defaultTypeId ?? '', consumption_date: toISODate(), grams_per_hen: first?.feed_grams_per_hen ?? 115, notes: '' },
  })
  const gid = watch('group_id'); const g = watch('grams_per_hen')
  const flock = flocks.find((f) => f.id === gid)
  const save = useMutation({ mutationFn: (v: ConsumptionForm) => recordConsumption(v, flock?.hen_count ?? 0), onSuccess: () => qc.invalidateQueries() })
  const del = useMutation({ mutationFn: removeConsumption, onSuccess: () => qc.invalidateQueries() })
  const kg = flock && Number.isFinite(g) ? (flock.hen_count * g) / 1000 : null
  const name = (id: string) => flocks.find((f) => f.id === id)?.name ?? ''
  const typeName = (id: string) => types.find((t) => t.id === id)?.name ?? ''
  if (flocks.length === 0) return null
  return (
    <Card title="Registrar consumo">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Lote" error={errors.group_id?.message}><Select {...register('group_id', { onChange: (e) => { const f = flocks.find((x) => x.id === e.target.value); if (f?.feed_grams_per_hen) setValue('grams_per_hen', f.feed_grams_per_hen); if (f?.feed_type_id) setValue('feed_type_id', f.feed_type_id) } })}>{flocks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
        <Field label="Pienso" error={errors.feed_type_id?.message}><Select {...register('feed_type_id')}><option value="">Elige…</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Fecha" error={errors.consumption_date?.message}><Input type="date" max={toISODate()} {...register('consumption_date')} /></Field>
        <Field label="g por gallina" error={errors.grams_per_hen?.message}><Input type="number" step="1" {...register('grams_per_hen', { valueAsNumber: true })} /></Field>
        <div className="flex items-end text-sm">{kg != null && <span>Total: <strong>{fmtNumber(kg, 2)} kg</strong> ({flock?.hen_count} gallinas)</span>}</div>
        <div className="col-span-2 sm:col-span-3"><Field label="Observaciones"><Textarea {...register('notes')} /></Field></div>
        {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>Guardar consumo</Button></div>
      </form>
      <p className="mt-2 text-xs text-earth-700">Si ya existe un consumo para ese lote, pienso y fecha, se corrige con un asiento compensatorio en el inventario.</p>
      {consumption.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-olive-700">Últimos consumos ({Math.min(consumption.length, 30)})</summary>
          <ul className="mt-2 divide-y divide-cream-200">
            {consumption.slice(0, 30).map((c) => (
              <li key={c.id} className="flex items-center justify-between py-1">
                <span>{formatDate(c.consumption_date)} · {name(c.group_id)} · {typeName(c.feed_type_id)} · {fmtNumber(c.grams_per_hen, 0)} g → {fmtNumber(c.total_kg, 2)} kg</span>
                <button className="text-alert-500 underline" disabled={del.isPending} onClick={() => { if (confirm('¿Eliminar este consumo? El pienso vuelve al stock con un ajuste.')) del.mutate(c.id) }}>Eliminar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {del.error && <div className="mt-2"><Alert tone="alert">{(del.error as Error).message}</Alert></div>}
    </Card>
  )
}

function PurchaseSection({ types, purchases, defaultTypeId }: { types: Feed['types']; purchases: Feed['purchases']; defaultTypeId?: string }) {
  const qc = useQueryClient()
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<PurchaseForm>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: { feed_type_id: defaultTypeId ?? '', purchase_date: toISODate(), quantity_kg: 25, total_price: 0, supplier: '', lot: '', expiry_date: '', notes: '' },
  })
  const save = useMutation({ mutationFn: recordPurchase, onSuccess: () => { qc.invalidateQueries(); reset({ ...watch(), quantity_kg: 25, total_price: 0, lot: '', expiry_date: '', notes: '' }) } })
  const voidIt = useMutation({ mutationFn: (id: string) => voidPurchase(id, 'Anulada por el usuario'), onSuccess: () => qc.invalidateQueries() })
  const q = watch('quantity_kg'); const p = watch('total_price')
  const perKg = Number.isFinite(q) && q > 0 && Number.isFinite(p) ? p / q : null
  const typeName = (id: string) => types.find((t) => t.id === id)?.name ?? ''
  const valid = purchases.filter((x) => !x.voided_at)
  const avg = weightedPricePerKg(valid.map((x) => ({ quantityKg: x.quantity_kg, totalPrice: x.total_price })))
  return (
    <Card title="Compras de pienso">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Pienso" error={errors.feed_type_id?.message}><Select {...register('feed_type_id')}><option value="">Elige…</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Fecha" error={errors.purchase_date?.message}><Input type="date" max={toISODate()} {...register('purchase_date')} /></Field>
        <Field label="Cantidad (kg)" error={errors.quantity_kg?.message}><Input type="number" step="0.1" {...register('quantity_kg', { valueAsNumber: true })} /></Field>
        <Field label="Precio total (€)" error={errors.total_price?.message} hint={perKg != null ? `${perKg.toLocaleString('es-ES', { maximumFractionDigits: 3 })} €/kg` : undefined}><Input type="number" step="0.01" {...register('total_price', { valueAsNumber: true })} /></Field>
        <Field label="Proveedor"><Input {...register('supplier')} /></Field>
        <Field label="Lote"><Input {...register('lot')} /></Field>
        <Field label="Caducidad" error={errors.expiry_date?.message}><Input type="date" {...register('expiry_date')} /></Field>
        <div className="col-span-2"><Field label="Observaciones"><Input {...register('notes')} /></Field></div>
        {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>Registrar compra</Button></div>
      </form>
      {avg != null && <p className="mt-3 text-sm">Precio medio ponderado: <strong>{avg.toLocaleString('es-ES', { maximumFractionDigits: 3 })} €/kg</strong></p>}
      {purchases.length > 0 && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-xs text-earth-700"><th className="py-1">Fecha</th><th>Pienso</th><th>kg</th><th>Total</th><th>€/kg</th><th>Lote / caduc.</th><th /></tr></thead>
            <tbody>
              {purchases.slice(0, 40).map((x) => (
                <tr key={x.id} className={`border-t border-cream-200 ${x.voided_at ? 'text-earth-500 line-through opacity-60' : ''}`}>
                  <td className="py-1">{formatDate(x.purchase_date)}</td><td>{typeName(x.feed_type_id)}</td><td>{fmtNumber(x.quantity_kg, 1)}</td>
                  <td>{eur(x.total_price)}</td><td>{x.price_per_kg.toLocaleString('es-ES', { maximumFractionDigits: 3 })}</td>
                  <td>{x.lot || '—'}{x.expiry_date ? ` · ${formatDate(x.expiry_date)}` : ''}</td>
                  <td className="text-right">{!x.voided_at && <button className="text-alert-500 underline" onClick={() => { if (confirm('¿Anular esta compra? Se registrará un ajuste que resta esos kg del stock.')) voidIt.mutate(x.id) }}>Anular</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {voidIt.error && <div className="mt-2"><Alert tone="alert">{(voidIt.error as Error).message}</Alert></div>}
    </Card>
  )
}

function AdjustmentSection({ types, defaultTypeId }: { types: Feed['types']; defaultTypeId?: string }) {
  const qc = useQueryClient()
  const { register, handleSubmit, reset, formState: { errors } } = useForm<AdjustmentForm>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: { feed_type_id: defaultTypeId ?? '', movement_date: toISODate(), kind: 'perdida', quantity_kg: 1, notes: '' },
  })
  const save = useMutation({ mutationFn: recordAdjustment, onSuccess: () => { qc.invalidateQueries(); reset({ feed_type_id: defaultTypeId ?? '', movement_date: toISODate(), kind: 'perdida', quantity_kg: 1, notes: '' }) } })
  return (
    <Card title="Ajustes y pérdidas">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Pienso" error={errors.feed_type_id?.message}><Select {...register('feed_type_id')}><option value="">Elige…</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Tipo"><Select {...register('kind')}><option value="perdida">Pérdida (humedad, plagas, derrame)</option><option value="ajuste">Ajuste por recuento (+/−)</option></Select></Field>
        <Field label="Fecha" error={errors.movement_date?.message}><Input type="date" max={toISODate()} {...register('movement_date')} /></Field>
        <Field label="Kg" error={errors.quantity_kg?.message} hint="Pérdida: cantidad perdida. Ajuste: positivo suma, negativo resta."><Input type="number" step="0.1" {...register('quantity_kg', { valueAsNumber: true })} /></Field>
        <div className="col-span-2"><Field label="Motivo (obligatorio)" error={errors.notes?.message}><Input {...register('notes')} /></Field></div>
        {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-3"><Button type="submit" variant="secondary" disabled={save.isPending}>Registrar</Button></div>
      </form>
    </Card>
  )
}

function MovementsSection({ feed }: { feed: Feed }) {
  const typeName = (id: string) => feed.types.find((t) => t.id === id)?.name ?? ''
  const rows = (): Row[] => feed.movements.slice().reverse().map((m) => ({
    Fecha: m.movement_date, Pienso: typeName(m.feed_type_id), Tipo: moveLabels[m.movement_type], Kg: m.quantity_kg, Notas: m.notes,
  }))
  return (
    <Card title="Movimientos de inventario" action={feed.movements.length > 0 && (
      <div className="flex gap-2">
        <Button variant="secondary" className="min-h-8" onClick={() => downloadCsv(rows(), 'inventario-pienso.csv')}>CSV</Button>
        <Button variant="secondary" className="min-h-8" onClick={() => downloadExcel(rows(), 'inventario-pienso.xlsx', 'Inventario')}>Excel</Button>
      </div>
    )}>
      {feed.movements.length === 0 ? <p className="text-sm text-earth-700">Sin movimientos todavía.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-xs text-earth-700"><th className="py-1">Fecha</th><th>Pienso</th><th>Tipo</th><th className="text-right">Kg</th><th>Notas</th></tr></thead>
            <tbody>
              {feed.movements.slice(0, 50).map((m) => (
                <tr key={m.id} className="border-t border-cream-200">
                  <td className="py-1">{formatDate(m.movement_date)}</td><td>{typeName(m.feed_type_id)}</td><td>{moveLabels[m.movement_type]}</td>
                  <td className={`text-right ${m.quantity_kg < 0 ? 'text-alert-500' : 'text-olive-700'}`}>{m.quantity_kg > 0 ? '+' : ''}{fmtNumber(m.quantity_kg, 2)}</td>
                  <td className="text-earth-700">{m.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {feed.movements.length > 50 && <p className="mt-2 text-xs text-earth-700">Se muestran los 50 más recientes; la exportación incluye todos.</p>}
        </div>
      )}
      <p className="mt-2 text-xs text-earth-700">El inventario no se edita ni se borra: las correcciones quedan como nuevos asientos para que sea auditable.</p>
    </Card>
  )
}

function SettingsSection({ settings }: { settings: Feed['settings'] }) {
  const qc = useQueryClient()
  const { register, handleSubmit, formState: { errors } } = useForm<FeedSettingsForm>({ resolver: zodResolver(feedSettingsSchema), defaultValues: settings })
  const save = useMutation({ mutationFn: saveFeedSettings, onSuccess: () => qc.invalidateQueries() })
  return (
    <Card title="Márgenes de compra">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-1 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Margen de seguridad (días)" error={errors.feed_margin_days?.message} hint="Días de pienso que quieres tener siempre de reserva."><Input type="number" {...register('feed_margin_days', { valueAsNumber: true })} /></Field>
        <Field label="Plazo de entrega (días)" error={errors.feed_delivery_days?.message}><Input type="number" {...register('feed_delivery_days', { valueAsNumber: true })} /></Field>
        <Field label="Cobertura por compra (días)" error={errors.feed_cover_days?.message} hint="Para calcular la cantidad recomendada."><Input type="number" {...register('feed_cover_days', { valueAsNumber: true })} /></Field>
        {save.error && <div className="sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="sm:col-span-3"><Button type="submit" variant="secondary" disabled={save.isPending}>Guardar márgenes</Button></div>
      </form>
    </Card>
  )
}
