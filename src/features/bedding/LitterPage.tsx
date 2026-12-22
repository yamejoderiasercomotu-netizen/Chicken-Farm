import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Alert, Button, Card, Field, Input, Select, Stat, Textarea } from '@/components/ui'
import {
  addAddition, addMeasurement, createBatch, deleteAddition, deleteCondition, deleteMaterial, saveCnRange, saveCondition,
  saveCoopConfig, saveMaterial, setBatchStatus, startNewLitter,
} from '@/data/repositories'
import {
  additionSchema, batchSchema, conditionSchema, coopConfigSchema, materialSchema, measurementSchema, newLitterSchema,
  type AdditionForm, type BatchForm, type ConditionForm, type CoopConfigForm, type MaterialForm, type MeasurementForm, type NewLitterForm,
} from '@/data/schemas'
import type { BeddingMaterial, Flock } from '@/data/types'
import { CN_STATUS_LABELS, compostAdvice, READINESS_LABELS, type Level } from '@/domain/compost'
import { formatDate, toISODate } from '@/lib/dates'
import { fmtNumber } from '@/lib/format'
import { useFarmData } from '@/features/farm/useFarmData'
import { useLitterModel, realRateSinceLitter, useLitterQueries } from './useLitterData'

const kindLabels = { paja: 'Paja', viruta: 'Viruta', serrin: 'Serrín', hojas: 'Hojas secas', deyecciones: 'Deyecciones', otro: 'Otro' }
const floorLabels = { tierra: 'Tierra', hormigon: 'Hormigón', madera: 'Madera', rejilla: 'Rejilla', otro: 'Otro' }
const nanToNull = { setValueAs: (v: string) => (v === '' || v == null ? null : Number(v)) }
const statusTone = { equilibrado: 'bg-olive-100 text-olive-700', exceso_nitrogeno: 'bg-orange-100 text-alert-500', exceso_carbono: 'bg-amber-100 text-warn-500', datos_insuficientes: 'bg-cream-200 text-earth-700' }
const levelStyle: Record<Level, string> = { ok: 'text-olive-700', aviso: 'text-warn-500', mal: 'text-alert-500', sin_dato: 'text-earth-700', info: 'text-forest-700' }
const levelIcon: Record<Level, string> = { ok: '✓', aviso: '!', mal: '✗', sin_dato: '?', info: 'i' }

export default function LitterPage() {
  const farm = useFarmData()
  const q = useLitterQueries()
  const [flockId, setFlockId] = useState('')
  const flock = farm.flocks.find((f) => f.id === (flockId || farm.flocks[0]?.id))
  const flockInput = farm.flockInputs.find((f) => f.id === flock?.id)

  const config = q.configs.find((c) => c.group_id === flock?.id)
  const realRate = useMemo(
    () => (flock && flockInput && config ? realRateSinceLitter(flockInput, farm.eggs, flock.id, config.litter_start_date) : null),
    [flock, flockInput, config, farm.eggs],
  )
  const model = useLitterModel(flock, flockInput, q, farm.latitude, realRate)

  if (farm.isLoading || q.isLoading) return <p className="text-sm text-earth-700">Cargando…</p>
  const err = farm.error ?? q.error
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Cama y compost</h1>
      {err && <Alert tone="alert">{err.message}</Alert>}
      {farm.flocks.length === 0 ? (
        <Alert tone="warn">Crea un lote en Gallinas para gestionar su cama.</Alert>
      ) : (
        <>
          {farm.flocks.length > 1 && (
            <Field label="Lote"><Select value={flock?.id} onChange={(e) => setFlockId(e.target.value)}>{farm.flocks.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
          )}
          {flock && !config && <CoopConfigCard flock={flock} materials={q.materials} existing={undefined} />}
          {flock && config && model && (
            <>
              <StatusSection model={model} flock={flock} range={q.range} />
              <PredictionSection model={model} />
              <ReadinessSection model={model} />
              <ChartSection model={model} range={q.range} />
              <AdditionsSection flock={flock} q={q} startDate={config.litter_start_date} />
              <ConditionsSection flock={flock} q={q} />
              <NewLitterSection flock={flock} materials={q.materials} />
              <details className="rounded-2xl border border-cream-200 bg-cream-50 p-4"><summary className="cursor-pointer font-semibold text-forest-700">Configuración del gallinero</summary>
                <div className="mt-3"><CoopConfigCard flock={flock} materials={q.materials} existing={config} /></div></details>
            </>
          )}
          <CompostSection q={q} />
          <MaterialsSection materials={q.materials} />
          <RangeSection range={q.range} />
        </>
      )}
    </div>
  )
}

type Model = NonNullable<ReturnType<typeof useLitterModel>>
type Q = ReturnType<typeof useLitterQueries>

function StatusSection({ model: m, flock, range }: { model: Model; flock: Flock; range: { min: number; max: number } }) {
  const cn = m.state.cn
  const kg = m.rec.needed && m.rec.needed.ok ? m.rec.needed.wetKg : null
  return (
    <Card title="Relación carbono/nitrógeno estimada">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusTone[m.status]}`}>{CN_STATUS_LABELS[m.status]}</span>
        {cn && m.status !== 'datos_insuficientes' && (
          <span className="text-2xl font-semibold">{fmtNumber(cn.central, 1)}<span className="text-base font-normal text-earth-700"> : 1</span></span>
        )}
        <span className="text-xs text-earth-700">Objetivo {range.min}–{range.max} · punto de referencia {fmtNumber(m.target, 1)}</span>
      </div>
      {m.status === 'datos_insuficientes' && <div className="mt-2"><Alert tone="warn">{!m.manure ? `Faltan datos de consumo de pienso de «${flock.name}» para estimar las deyecciones (sección Pienso).` : 'Faltan aportes de cama o datos para calcular la relación.'}</Alert></div>}
      {cn && m.status !== 'datos_insuficientes' && (
        <p className="mt-2 text-sm">
          Intervalo estimado: <strong>{fmtNumber(cn.min, 1)} – {fmtNumber(cn.max, 1)}</strong> · incertidumbre de las deyecciones <strong>{m.manure?.uncertainty}</strong>.
          {m.state.statusAmbiguous && ' El intervalo cruza el objetivo: no se puede asegurar si está equilibrada; mide o analiza una muestra.'}
        </p>
      )}
      {m.status !== 'datos_insuficientes' && m.rec.kind !== 'ninguna' && m.rec.needed && (
        <div className="mt-3">
          {m.rec.needed.ok ? (
            m.rec.needed.wetKg > 0 && <Alert tone="warn">
              {m.rec.kind === 'anadir_carbono' ? `Para llegar a ${fmtNumber(m.target, 1)} añade ≈ ${fmtNumber(kg ?? 0, 1)} kg de ${m.carbonMat?.name.toLowerCase()} (${fmtNumber(m.rec.needed.dmKg, 1)} kg de materia seca).` : `Para llegar a ${fmtNumber(m.target, 1)} faltan ≈ ${fmtNumber(kg ?? 0, 1)} kg de ${m.nitrogenMat?.name.toLowerCase()} (${fmtNumber(m.rec.needed.dmKg, 1)} kg de materia seca).`}
            </Alert>
          ) : <Alert tone="warn">{m.rec.needed.reason}</Alert>}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Cama: carbono" value={`${fmtNumber(m.state.additions.carbonKg, 2)} kg`} hint={`${fmtNumber(m.state.additions.dmKg, 1)} kg MS de ${fmtNumber(m.state.additions.wetKg, 1)} húmedos`} />
        <Stat label="Cama: nitrógeno" value={`${fmtNumber(m.state.additions.nitrogenKg, 3)} kg`} hint={m.state.additions.cn ? `C/N de la cama ${fmtNumber(m.state.additions.cn, 0)}` : undefined} />
        <Stat label="Deyecciones: C" value={m.manure ? `${fmtNumber(m.manure.carbonKg.central, 2)} kg` : '—'} hint={m.manure ? `${fmtNumber(m.manure.carbonKg.min, 1)}–${fmtNumber(m.manure.carbonKg.max, 1)}` : undefined} />
        <Stat label="Deyecciones: N" value={m.manure ? `${fmtNumber(m.manure.nitrogenKg.central, 3)} kg` : '—'} hint={m.manure ? `${fmtNumber(m.manure.nitrogenKg.min, 2)}–${fmtNumber(m.manure.nitrogenKg.max, 2)}` : undefined} />
        <Stat label="Carbono acumulado" value={`${fmtNumber(m.state.carbonKg.central, 2)} kg`} />
        <Stat label="Nitrógeno acumulado" value={`${fmtNumber(m.state.nitrogenKg.central, 3)} kg`} />
        <Stat label="Deyecciones (MS)" value={m.manure ? `${fmtNumber(m.manure.dmKg.central, 1)} kg` : '—'} hint={m.manure ? `≈ ${fmtNumber(m.manure.freshKg.central, 0)} kg frescas · ${m.henDays} gallinas-día` : undefined} />
        <Stat label="Días de cama" value={m.daysAccumulated} hint={`Desde ${formatDate(m.start)}`} />
      </div>

      {m.manure && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-olive-700">Hipótesis y limitaciones de la estimación</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-earth-700">
            {m.manure.assumptions.map((a) => <li key={a}>{a}</li>)}
            <li>{m.crudeProtein != null ? `Proteína del pienso: ${fmtNumber(m.crudeProtein, 1)} % (de tu último análisis).` : 'Sin análisis del pienso del lote: se usa un rango de proteína supuesto.'}</li>
            <li>No se contabilizan pérdidas de carbono por descomposición, ni la humedad perdida por evaporación. Los valores de los materiales son los que hayas editado.</li>
            <li>Los cálculos se hacen sobre materia seca mediante balance de masas, no con promedios de relaciones C/N.</li>
          </ul>
        </details>
      )}
    </Card>
  )
}

function PredictionSection({ model: m }: { model: Model }) {
  const p = m.prediction
  return (
    <Card title="Predicciones de la cama (estimación)">
      <ul className="space-y-2 text-sm">
        <li><strong>Próxima paja:</strong>{' '}
          {p.kind === 'ahora' && <>conviene añadir <strong>ahora</strong>{p.wetKg != null && <> ≈ {fmtNumber(p.wetKg, 1)} kg</>}. {p.note}</>}
          {p.kind === 'futuro' && <>hacia el <strong>{formatDate(p.date)}</strong> (en {p.daysUntil} días){p.wetKg != null && <>, ≈ {fmtNumber(p.wetKg, 1)} kg</>}. {p.note}</>}
          {(p.kind === 'no_necesaria' || p.kind === 'sin_datos') && p.note}
        </li>
        <li><strong>Revisar o renovar la cama:</strong> {m.reviewOverdue ? <span className="text-warn-500">ya toca (frecuencia configurada: cada {m.config.renewal_days} días).</span> : <>el {formatDate(m.reviewDate)}.</>}</li>
        <li><strong>Lista para retirar y compostar:</strong> {READINESS_LABELS[m.readiness.readiness].toLowerCase()}. Tiempo mínimo orientativo: {m.config.min_days_for_compost} días ({m.daysAccumulated} acumulados).</li>
      </ul>
      <p className="mt-2 text-xs text-earth-700">Se recalculan al cambiar el número de gallinas, las aportaciones o el consumo de pienso. Son estimaciones, no mediciones.</p>
    </Card>
  )
}

function ReadinessSection({ model: m }: { model: Model }) {
  const r = m.readiness
  return (
    <Card title="¿Lista para compostar?">
      <p className="mb-2 text-sm font-medium">{READINESS_LABELS[r.readiness]}</p>
      <ul className="space-y-1 text-sm">
        {r.criteria.map((c) => (
          <li key={c.key} className="flex gap-2">
            <span className={`w-4 shrink-0 text-center font-bold ${levelStyle[c.level]}`} aria-hidden>{levelIcon[c.level]}</span>
            <span><strong>{c.label}:</strong> <span className="text-earth-700">{c.detail}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-earth-700">{r.note}</p>
    </Card>
  )
}

function ChartSection({ model: m, range }: { model: Model; range: { min: number; max: number } }) {
  const data = m.timeline.filter((p) => p.cn != null).map((p) => ({ fecha: formatDate(p.date).slice(0, 6), cn: Number((p.cn as number).toFixed(1)), paja: Number(p.strawNitrogenKg.toFixed(3)) }))
  if (data.length < 2) return null
  return (
    <Card title="Evolución estimada de C/N">
      <div className="h-64" role="img" aria-label="Evolución estimada de la relación C/N">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ebe2cc" />
            <XAxis dataKey="fecha" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <ReferenceLine y={range.min} stroke="#7d9238" strokeDasharray="4 3" />
            <ReferenceLine y={range.max} stroke="#7d9238" strokeDasharray="4 3" />
            <Line dataKey="cn" name="C/N estimada" stroke="#2f4a2c" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-earth-700">Líneas discontinuas: rango objetivo. Valor central; el intervalo de incertidumbre se muestra arriba.</p>
    </Card>
  )
}

function AdditionsSection({ flock, q, startDate }: { flock: Flock; q: Q; startDate: string }) {
  const qc = useQueryClient()
  const { register, handleSubmit, reset, formState: { errors } } = useForm<AdditionForm>({
    resolver: zodResolver(additionSchema),
    defaultValues: { group_id: flock.id, material_id: q.materials.find((m) => m.kind === 'paja')?.id ?? '', addition_date: toISODate(), quantity_kg: 10, moisture_pct: null, notes: '' },
  })
  const save = useMutation({ mutationFn: addAddition, onSuccess: () => { qc.invalidateQueries(); reset({ group_id: flock.id, material_id: q.materials.find((m) => m.kind === 'paja')?.id ?? '', addition_date: toISODate(), quantity_kg: 10, moisture_pct: null, notes: '' }) } })
  const del = useMutation({ mutationFn: deleteAddition, onSuccess: () => qc.invalidateQueries() })
  const name = (id: string) => q.materials.find((m) => m.id === id)?.name ?? ''
  const rows = q.additions.filter((a) => a.group_id === flock.id)
  return (
    <Card title="Aportaciones de cama">
      <form onSubmit={handleSubmit((v) => save.mutate({ ...v, group_id: flock.id }))} className="grid grid-cols-2 gap-3 sm:grid-cols-4" noValidate>
        <Field label="Material" error={errors.material_id?.message}><Select {...register('material_id')}><option value="">Elige…</option>{q.materials.filter((m) => m.kind !== 'deyecciones').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Fecha" error={errors.addition_date?.message}><Input type="date" max={toISODate()} {...register('addition_date')} /></Field>
        <Field label="Cantidad (kg húmedos)" error={errors.quantity_kg?.message}><Input type="number" step="0.1" {...register('quantity_kg', { valueAsNumber: true })} /></Field>
        <Field label="Humedad (%)" error={errors.moisture_pct?.message} hint="Opcional"><Input type="number" step="1" {...register('moisture_pct', nanToNull)} /></Field>
        <div className="col-span-2 sm:col-span-4"><Field label="Observaciones"><Input {...register('notes')} /></Field></div>
        {save.error && <div className="col-span-2 sm:col-span-4"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-4"><Button type="submit" disabled={save.isPending}>Registrar aportación</Button></div>
      </form>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-cream-200 text-sm">
          {rows.slice(0, 20).map((a) => (
            <li key={a.id} className={`flex items-center justify-between py-1 ${a.addition_date < startDate ? 'opacity-50' : ''}`}>
              <span>{formatDate(a.addition_date)} · {name(a.material_id)} · {fmtNumber(a.quantity_kg, 1)} kg{a.moisture_pct != null ? ` · ${a.moisture_pct} % humedad` : ''}{a.addition_date < startDate ? ' (cama anterior, no cuenta)' : ''}{a.notes ? ` · ${a.notes}` : ''}</span>
              <button className="text-alert-500 underline" disabled={del.isPending} onClick={() => { if (confirm('¿Eliminar esta aportación?')) del.mutate(a.id) }}>Eliminar</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function ConditionsSection({ flock, q }: { flock: Flock; q: Q }) {
  const qc = useQueryClient()
  const blank: ConditionForm = { group_id: flock.id, measured_on: toISODate(), moisture_pct: null, temperature_c: null, odor: '', compaction: '', wet_zones: '', decomposition: '', hygiene: '', notes: '' }
  const { register, handleSubmit, reset, formState: { errors } } = useForm<ConditionForm>({ resolver: zodResolver(conditionSchema), defaultValues: blank })
  const save = useMutation({ mutationFn: saveCondition, onSuccess: () => { qc.invalidateQueries(); reset(blank) } })
  const del = useMutation({ mutationFn: deleteCondition, onSuccess: () => qc.invalidateQueries() })
  const rows = q.conditions.filter((c) => c.group_id === flock.id)
  return (
    <Card title="Condiciones de la cama">
      <form onSubmit={handleSubmit((v) => save.mutate({ ...v, group_id: flock.id }))} className="grid grid-cols-2 gap-3 sm:grid-cols-4" noValidate>
        <Field label="Fecha" error={errors.measured_on?.message}><Input type="date" max={toISODate()} {...register('measured_on')} /></Field>
        <Field label="Humedad (%)" error={errors.moisture_pct?.message}><Input type="number" step="1" {...register('moisture_pct', nanToNull)} /></Field>
        <Field label="Temperatura (°C)" error={errors.temperature_c?.message}><Input type="number" step="0.5" {...register('temperature_c', nanToNull)} /></Field>
        <Field label="Olor"><Select {...register('odor')}><option value="">Sin anotar</option><option value="ninguno">Sin olor</option><option value="tierra">A tierra</option><option value="amoniaco_leve">Amoniaco leve</option><option value="amoniaco_fuerte">Amoniaco fuerte</option><option value="putrido">Pútrido</option></Select></Field>
        <Field label="Compactación"><Select {...register('compaction')}><option value="">Sin anotar</option><option value="suelta">Suelta</option><option value="normal">Normal</option><option value="compactada">Compactada</option></Select></Field>
        <Field label="Zonas húmedas"><Select {...register('wet_zones')}><option value="">Sin anotar</option><option value="no">No</option><option value="si">Sí</option></Select></Field>
        <Field label="Descomposición"><Select {...register('decomposition')}><option value="">Sin anotar</option><option value="ninguna">Ninguna</option><option value="inicial">Inicial</option><option value="avanzada">Avanzada</option></Select></Field>
        <Field label="Higiene"><Select {...register('hygiene')}><option value="">Sin valorar</option><option value="buena">Buena</option><option value="regular">Regular</option><option value="mala">Mala</option></Select></Field>
        <div className="col-span-2 sm:col-span-4"><Field label="Observaciones"><Textarea {...register('notes')} /></Field></div>
        {save.error && <div className="col-span-2 sm:col-span-4"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-4"><Button type="submit" disabled={save.isPending}>Guardar medición</Button><span className="ml-2 text-xs text-earth-700">Si ya existe una medición ese día, se actualiza.</span></div>
      </form>
      {rows.length > 0 && (
        <ul className="mt-3 divide-y divide-cream-200 text-sm">
          {rows.slice(0, 10).map((c) => (
            <li key={c.id} className="flex items-center justify-between py-1">
              <span>{formatDate(c.measured_on)} · {c.moisture_pct != null ? `${c.moisture_pct} % hum.` : 'hum. —'} · {c.temperature_c != null ? `${c.temperature_c} °C` : '— °C'}{c.odor ? ` · ${c.odor.replace('_', ' ')}` : ''}{c.hygiene ? ` · higiene ${c.hygiene}` : ''}</span>
              <button className="text-alert-500 underline" onClick={() => { if (confirm('¿Eliminar esta medición?')) del.mutate(c.id) }}>Eliminar</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function NewLitterSection({ flock, materials }: { flock: Flock; materials: BeddingMaterial[] }) {
  const qc = useQueryClient()
  const { register, handleSubmit, formState: { errors } } = useForm<NewLitterForm>({
    resolver: zodResolver(newLitterSchema), defaultValues: { date: toISODate(), material_id: materials.find((m) => m.kind === 'paja')?.id ?? '', wet_kg: 20, moisture_pct: null },
  })
  const save = useMutation({ mutationFn: (v: NewLitterForm) => startNewLitter(flock.id, v), onSuccess: () => qc.invalidateQueries() })
  return (
    <Card title="Retirar la cama y empezar una nueva">
      <p className="mb-2 text-sm text-earth-700">Al retirar la cama, el balance C/N vuelve a empezar desde la fecha indicada. Las aportaciones anteriores se conservan en el historial pero dejan de contar. Crea después un lote de compost abajo.</p>
      <form onSubmit={handleSubmit((v) => { if (confirm('¿Reiniciar la cama de este lote? El balance empezará de nuevo.')) save.mutate(v) })} className="grid grid-cols-2 gap-3 sm:grid-cols-4" noValidate>
        <Field label="Fecha" error={errors.date?.message}><Input type="date" max={toISODate()} {...register('date')} /></Field>
        <Field label="Material inicial" error={errors.material_id?.message}><Select {...register('material_id')}><option value="">Elige…</option>{materials.filter((m) => m.kind !== 'deyecciones').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Cantidad (kg)" error={errors.wet_kg?.message}><Input type="number" step="0.1" {...register('wet_kg', { valueAsNumber: true })} /></Field>
        <Field label="Humedad (%)"><Input type="number" step="1" {...register('moisture_pct', nanToNull)} /></Field>
        {save.error && <div className="col-span-2 sm:col-span-4"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-4"><Button type="submit" variant="secondary" disabled={save.isPending}>Retirar cama y reiniciar</Button></div>
      </form>
    </Card>
  )
}

function CoopConfigCard({ flock, materials, existing }: { flock: Flock; materials: BeddingMaterial[]; existing: ReturnType<typeof useLitterQueries>['configs'][number] | undefined }) {
  const qc = useQueryClient()
  const paja = materials.find((m) => m.kind === 'paja')?.id ?? ''
  const { register, handleSubmit, formState: { errors } } = useForm<CoopConfigForm>({
    resolver: zodResolver(coopConfigSchema),
    defaultValues: existing ? {
      group_id: flock.id, area_m2: existing.area_m2, floor_type: existing.floor_type ?? 'tierra', thickness_cm: existing.thickness_cm, renewal_days: existing.renewal_days,
      min_days_for_compost: existing.min_days_for_compost, carbon_material_id: existing.carbon_material_id ?? '', nitrogen_material_id: existing.nitrogen_material_id ?? '',
      cn_target: existing.cn_target, litter_start_date: existing.litter_start_date, initial_material_id: '', initial_kg: null, initial_moisture_pct: null,
    } : {
      group_id: flock.id, area_m2: null, floor_type: 'tierra', thickness_cm: null, renewal_days: 30, min_days_for_compost: 60, carbon_material_id: paja,
      nitrogen_material_id: materials.find((m) => m.kind === 'deyecciones')?.id ?? '', cn_target: null, litter_start_date: toISODate(), initial_material_id: paja, initial_kg: null, initial_moisture_pct: null,
    },
  })
  const save = useMutation({ mutationFn: (v: CoopConfigForm) => saveCoopConfig({ ...v, group_id: flock.id }, existing), onSuccess: () => qc.invalidateQueries() })
  const carbonOptions = materials.filter((m) => m.kind !== 'deyecciones')
  return (
    <Card title={existing ? undefined : `Configura el gallinero de «${flock.name}»`}>
      {!existing && <p className="mb-3 text-sm text-earth-700">Indica los datos de la cama actual para empezar a calcular el balance de carbono y nitrógeno.</p>}
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Superficie (m²)" error={errors.area_m2?.message}><Input type="number" step="0.1" {...register('area_m2', nanToNull)} /></Field>
        <Field label="Tipo de suelo"><Select {...register('floor_type')}>{Object.entries(floorLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Espesor de la cama (cm)" error={errors.thickness_cm?.message}><Input type="number" step="0.5" {...register('thickness_cm', nanToNull)} /></Field>
        <Field label="Revisar/renovar cada (días)" error={errors.renewal_days?.message}><Input type="number" {...register('renewal_days', { valueAsNumber: true })} /></Field>
        <Field label="Mínimo de días antes de compostar" error={errors.min_days_for_compost?.message} hint="Criterio orientativo, editable."><Input type="number" {...register('min_days_for_compost', { valueAsNumber: true })} /></Field>
        <Field label="C/N objetivo" error={errors.cn_target?.message} hint="Vacío = punto medio del rango."><Input type="number" step="0.5" {...register('cn_target', nanToNull)} /></Field>
        <Field label="Material carbonoso de reposición"><Select {...register('carbon_material_id')}><option value="">Automático (paja)</option>{carbonOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Material rico en nitrógeno"><Select {...register('nitrogen_material_id')}><option value="">Automático (deyecciones)</option>{materials.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        {!existing && (
          <>
            <Field label="Fecha de colocación de la cama" error={errors.litter_start_date?.message}><Input type="date" max={toISODate()} {...register('litter_start_date')} /></Field>
            <Field label="Material inicial"><Select {...register('initial_material_id')}><option value="">Elige…</option>{carbonOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Cantidad inicial (kg)" error={errors.initial_kg?.message}><Input type="number" step="0.1" {...register('initial_kg', nanToNull)} /></Field>
            <Field label="Humedad inicial (%)"><Input type="number" step="1" {...register('initial_moisture_pct', nanToNull)} /></Field>
          </>
        )}
        {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>{existing ? 'Guardar configuración' : 'Crear configuración'}</Button></div>
      </form>
    </Card>
  )
}

function MaterialsSection({ materials }: { materials: BeddingMaterial[] }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<BeddingMaterial | 'new' | null>(null)
  const del = useMutation({ mutationFn: deleteMaterial, onSuccess: () => qc.invalidateQueries() })
  return (
    <Card title="Base de materiales" action={!editing && <Button variant="secondary" className="min-h-8" onClick={() => setEditing('new')}>Nuevo material</Button>}>
      <p className="mb-2 text-sm text-earth-700">Valores sobre materia seca. Los marcados «estimado» son orientativos de partida: edítalos con datos de tu material o de un análisis.</p>
      {editing && <MaterialForm material={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="text-xs text-earth-700 [&_th]:whitespace-nowrap [&_th]:pr-3"><th className="min-w-40 py-1">Material</th><th>MS %</th><th>Hum. %</th><th>C %MS</th><th>N %MS</th><th>C/N</th><th>Dens.</th><th /></tr></thead>
          <tbody>
            {materials.map((m) => (
              <tr key={m.id} className="border-t border-cream-200 [&_td]:pr-3">
                <td className="py-1">{m.name} <span className="text-xs text-earth-700">({kindLabels[m.kind]}{m.is_estimate ? ', estimado' : ''})</span></td>
                <td>{fmtNumber(m.dry_matter_pct, 0)}</td><td>{fmtNumber(100 - m.dry_matter_pct, 0)}</td><td>{fmtNumber(m.carbon_pct_dm, 1)}</td><td>{fmtNumber(m.nitrogen_pct_dm, 2)}</td>
                <td>{fmtNumber(m.carbon_pct_dm / m.nitrogen_pct_dm, 0)}</td><td>{m.bulk_density_kg_m3 ?? '—'}</td>
                <td className="space-x-2 whitespace-nowrap text-right"><button className="text-olive-700 underline" onClick={() => setEditing(m)}>Editar</button>
                  <button className="text-alert-500 underline" onClick={() => { if (confirm(`¿Eliminar "${m.name}"? Solo si no tiene aportaciones.`)) del.mutate(m.id) }}>Eliminar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {del.error && <div className="mt-2"><Alert tone="alert">{(del.error as Error).message}</Alert></div>}
    </Card>
  )
}

function MaterialForm({ material, onDone }: { material: BeddingMaterial | null; onDone: () => void }) {
  const qc = useQueryClient()
  const { register, handleSubmit, formState: { errors } } = useForm<MaterialForm>({
    resolver: zodResolver(materialSchema),
    defaultValues: material ? { name: material.name, kind: material.kind, dry_matter_pct: material.dry_matter_pct, carbon_pct_dm: material.carbon_pct_dm, nitrogen_pct_dm: material.nitrogen_pct_dm, bulk_density_kg_m3: material.bulk_density_kg_m3, source_note: material.source_note ?? '' }
      : { name: '', kind: 'paja', dry_matter_pct: 88, carbon_pct_dm: 45, nitrogen_pct_dm: 0.6, bulk_density_kg_m3: null, source_note: '' },
  })
  const save = useMutation({ mutationFn: (v: MaterialForm) => saveMaterial(v, material?.id), onSuccess: () => { qc.invalidateQueries(); onDone() } })
  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} className="mb-3 grid grid-cols-2 gap-3 rounded-xl bg-cream-100 p-3 sm:grid-cols-3" noValidate>
      <Field label="Nombre" error={errors.name?.message}><Input {...register('name')} /></Field>
      <Field label="Tipo"><Select {...register('kind')}>{Object.entries(kindLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label="Materia seca (%)" error={errors.dry_matter_pct?.message}><Input type="number" step="0.1" {...register('dry_matter_pct', { valueAsNumber: true })} /></Field>
      <Field label="Carbono (% s. m. s.)" error={errors.carbon_pct_dm?.message}><Input type="number" step="0.1" {...register('carbon_pct_dm', { valueAsNumber: true })} /></Field>
      <Field label="Nitrógeno (% s. m. s.)" error={errors.nitrogen_pct_dm?.message}><Input type="number" step="0.01" {...register('nitrogen_pct_dm', { valueAsNumber: true })} /></Field>
      <Field label="Densidad (kg/m³)" error={errors.bulk_density_kg_m3?.message}><Input type="number" step="1" {...register('bulk_density_kg_m3', nanToNull)} /></Field>
      <div className="col-span-2 sm:col-span-3"><Field label="Fuente o nota"><Input {...register('source_note')} placeholder="Ej.: análisis de laboratorio de marzo" /></Field></div>
      {save.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
      <div className="col-span-2 flex gap-2 sm:col-span-3"><Button type="submit" disabled={save.isPending}>Guardar</Button><Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button></div>
    </form>
  )
}

function CompostSection({ q }: { q: Q }) {
  const qc = useQueryClient()
  const bForm = useForm<BatchForm>({ resolver: zodResolver(batchSchema), defaultValues: { name: '', started_on: '', source_notes: '' } })
  const mForm = useForm<MeasurementForm>({ resolver: zodResolver(measurementSchema), defaultValues: { batch_id: q.batches[0]?.id ?? '', measured_on: toISODate(), temperature_c: null, moisture_pct: null, turned: false, notes: '' } })
  const addB = useMutation({ mutationFn: createBatch, onSuccess: () => { qc.invalidateQueries(); bForm.reset() } })
  const addM = useMutation({ mutationFn: addMeasurement, onSuccess: () => { qc.invalidateQueries(); mForm.reset({ ...mForm.getValues(), temperature_c: null, moisture_pct: null, turned: false, notes: '' }) } })
  const status = useMutation({ mutationFn: ({ id, s }: { id: string; s: 'planificado' | 'activo' | 'maduracion' | 'terminado' }) => setBatchStatus(id, s), onSuccess: () => qc.invalidateQueries() })
  const stLabel = { planificado: 'Planificado', activo: 'Activo', maduracion: 'Maduración', terminado: 'Terminado' }
  return (
    <Card title="Lotes de compost">
      <form onSubmit={bForm.handleSubmit((v) => addB.mutate(v))} className="grid grid-cols-2 gap-3 sm:grid-cols-3" noValidate>
        <Field label="Nuevo lote" error={bForm.formState.errors.name?.message}><Input placeholder="Ej.: Compost diciembre" {...bForm.register('name')} /></Field>
        <Field label="Inicio (si ya empezó)"><Input type="date" {...bForm.register('started_on')} /></Field>
        <Field label="Origen / notas"><Input {...bForm.register('source_notes')} /></Field>
        {addB.error && <div className="col-span-2 sm:col-span-3"><Alert tone="alert">{(addB.error as Error).message}</Alert></div>}
        <div className="col-span-2 sm:col-span-3"><Button type="submit" variant="secondary" disabled={addB.isPending}>Crear lote</Button></div>
      </form>

      {q.batches.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-cream-200 text-sm">
            {q.batches.map((b) => {
              const ms = q.measurements.filter((m) => m.batch_id === b.id)
              const last = ms[0]
              const advice = last ? compostAdvice(last.temperature_c, last.moisture_pct) : []
              return (
                <li key={b.id} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{b.name}{b.started_on ? ` · desde ${formatDate(b.started_on)}` : ''}</span>
                    <Select aria-label={`Estado de ${b.name}`} className="max-w-40" value={b.status} onChange={(e) => status.mutate({ id: b.id, s: e.target.value as typeof b.status })}>{Object.entries(stLabel).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                  </div>
                  {last && <p className="text-xs text-earth-700">Última medición {formatDate(last.measured_on)}: {last.temperature_c != null ? `${last.temperature_c} °C` : '— °C'}, {last.moisture_pct != null ? `${last.moisture_pct} % humedad` : 'humedad —'}{last.turned ? ', volteado' : ''} · {ms.filter((m) => m.turned).length} volteos</p>}
                  {advice.map((a) => <p key={a} className="text-xs text-warn-500">{a}</p>)}
                </li>
              )
            })}
          </ul>
          <form onSubmit={mForm.handleSubmit((v) => addM.mutate(v))} className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-cream-100 p-3 sm:grid-cols-4" noValidate>
            <Field label="Lote de compost" error={mForm.formState.errors.batch_id?.message}><Select {...mForm.register('batch_id')}><option value="">Elige…</option>{q.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Fecha"><Input type="date" max={toISODate()} {...mForm.register('measured_on')} /></Field>
            <Field label="Temperatura (°C)"><Input type="number" step="0.5" {...mForm.register('temperature_c', nanToNull)} /></Field>
            <Field label="Humedad (%)"><Input type="number" step="1" {...mForm.register('moisture_pct', nanToNull)} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...mForm.register('turned')} /> He volteado el montón</label>
            <div className="col-span-2 sm:col-span-3"><Field label="Observaciones"><Input {...mForm.register('notes')} /></Field></div>
            {addM.error && <div className="col-span-2 sm:col-span-4"><Alert tone="alert">{(addM.error as Error).message}</Alert></div>}
            <div className="col-span-2 sm:col-span-4"><Button type="submit" disabled={addM.isPending}>Registrar medición</Button></div>
          </form>
        </>
      )}
      <p className="mt-2 text-xs text-earth-700">Los consejos de temperatura y humedad son orientativos. Los avisos de volteo en el calendario llegan en la Fase 6.</p>
    </Card>
  )
}

function RangeSection({ range }: { range: { min: number; max: number } }) {
  const qc = useQueryClient()
  const [min, setMin] = useState(String(range.min))
  const [max, setMax] = useState(String(range.max))
  const invalid = !(Number(min) > 0) || !(Number(max) >= Number(min)) || Number(max) > 100
  const save = useMutation({ mutationFn: () => saveCnRange(Number(min), Number(max)), onSuccess: () => qc.invalidateQueries() })
  return (
    <Card title="Rango C/N objetivo">
      <p className="mb-2 text-sm text-earth-700">Referencia inicial 25:1 a 30:1, configurable según el método de compostaje y los materiales.</p>
      <div className="flex items-end gap-2">
        <div className="w-28"><Field label="Mínimo"><Input type="number" step="0.5" value={min} onChange={(e) => setMin(e.target.value)} /></Field></div>
        <div className="w-28"><Field label="Máximo" error={invalid ? 'Revisa los valores' : undefined}><Input type="number" step="0.5" value={max} onChange={(e) => setMax(e.target.value)} /></Field></div>
        <Button variant="secondary" disabled={invalid || save.isPending} onClick={() => save.mutate()}>Guardar</Button>
      </div>
      {save.error && <div className="mt-2"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
    </Card>
  )
}

