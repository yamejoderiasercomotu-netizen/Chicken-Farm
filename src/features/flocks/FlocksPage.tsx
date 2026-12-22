import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui'
import {
  changeHenCount, createFlock, deleteFlock, updateFlock, updateLatitude,
} from '@/data/repositories'
import {
  flockFormSchema, henChangeSchema, type FlockForm, type HenChangeForm,
} from '@/data/schemas'
import type { Flock } from '@/data/types'
import {
  ageInWeeks, BREED_PROFILE_LIST, BREED_PROFILES, estimateLayingRate, layingHens, project, scenarios,
} from '@/domain/eggs'
import { formatDate, parseISODate, toISODate } from '@/lib/dates'
import { fmtNumber, fmtPercent } from '@/lib/format'
import { useFarmData } from '@/features/farm/useFarmData'

const farmLabels = { ecologica: 'Ecológica', campera: 'Campera', suelo: 'Suelo', convencional: 'Convencional' }
const statusLabels = { produccion: 'En producción', recria: 'Recría', descanso: 'Descanso' }
const reasonLabels = { incorporacion: 'Incorporación', baja: 'Baja', mortalidad: 'Mortalidad', ajuste: 'Ajuste' }

export default function FlocksPage() {
  const { flocks, history, latitude, isLoading, error } = useFarmData()
  const [editing, setEditing] = useState<Flock | 'new' | null>(null)
  const [changing, setChanging] = useState<Flock | null>(null)

  if (isLoading) return <p className="text-sm text-earth-700">Cargando…</p>
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-forest-700">Gallinas</h1>
        {!editing && <Button onClick={() => setEditing('new')}>Nuevo lote</Button>}
      </div>
      {error && <Alert tone="alert">{error.message}</Alert>}

      {editing && <FlockFormCard flock={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      {changing && <HenChangeCard flock={changing} onDone={() => setChanging(null)} />}

      {flocks.length === 0 && !editing && (
        <Card><p className="text-sm text-earth-700">Todavía no has creado ningún lote. Crea el primero para empezar a registrar huevos.</p></Card>
      )}

      {flocks.map((f) => (
        <FlockCard key={f.id} flock={f} latitude={latitude} onEdit={() => setEditing(f)} onChange={() => setChanging(f)}
          history={history.filter((h) => h.group_id === f.id).slice().reverse()} />
      ))}

      <LatitudeCard latitude={latitude} />
    </div>
  )
}

function FlockCard({ flock, latitude, history, onEdit, onChange }: {
  flock: Flock; latitude: number; history: ReturnType<typeof useFarmData>['history']; onEdit: () => void; onChange: () => void
}) {
  const qc = useQueryClient()
  const del = useMutation({
    mutationFn: () => deleteFlock(flock.id),
    onSuccess: () => qc.invalidateQueries(),
  })
  const today = toISODate()
  const hens = layingHens(flock.hen_count, flock.unproductive_count)
  const ageWeeks = flock.birth_date ? ageInWeeks(parseISODate(flock.birth_date), parseISODate(today)) : null
  const estimate = flock.status !== 'produccion' ? null
    : flock.laying_rate_manual != null || ageWeeks != null
      ? estimateLayingRate({
          breedProfile: flock.breed_profile, ageWeeks: ageWeeks ?? 0, date: parseISODate(today), latitude,
          conditionFactor: flock.condition_factor, manualRate: flock.laying_rate_manual,
        })
      : null
  const proj = estimate ? project(hens, estimate.rate) : null
  const scen = estimate ? scenarios(hens, estimate.rate) : null

  return (
    <Card title={flock.name} action={<span className="rounded-full bg-olive-100 px-2 py-0.5 text-xs text-olive-700">{statusLabels[flock.status]}</span>}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <Info label="Gallinas" value={`${flock.hen_count}${flock.unproductive_count ? ` (${flock.unproductive_count} improductivas)` : ''}`} />
        <Info label="Raza" value={flock.breed} />
        <Info label="Explotación" value={farmLabels[flock.farm_type]} />
        <Info label="Edad" value={ageWeeks != null ? `${fmtNumber(ageWeeks / (52 / 12), 1)} meses${flock.birth_date_estimated ? ' (estimada)' : ''}` : 'Sin datos'} />
      </dl>
      {flock.notes && <p className="mt-2 text-sm text-earth-700">{flock.notes}</p>}

      <div className="mt-4 rounded-xl bg-cream-100 p-3">
        <h3 className="mb-2 text-sm font-semibold text-forest-700">Producción prevista (estimación)</h3>
        {flock.status !== 'produccion' ? (
          <p className="text-sm text-earth-700">El lote no está en producción: no se prevé puesta.</p>
        ) : !estimate || !proj || !scen ? (
          <Alert tone="warn">Datos insuficientes: indica la fecha de nacimiento (o la edad) o fija una tasa de puesta manual.</Alert>
        ) : (
          <>
            <p className="text-sm">
              Tasa de puesta estimada: <strong>{fmtPercent(estimate.rate)}</strong>{' '}
              {estimate.isManual ? '(fijada manualmente)' : `(modelo ${BREED_PROFILES[flock.breed_profile].label})`}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <Big label="Diaria" v={proj.daily} /><Big label="Semanal" v={proj.weekly} />
              <Big label="Mensual" v={proj.monthly} /><Big label="Anual" v={proj.annual} />
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-xs text-earth-700"><th className="py-1">Escenario</th><th>Tasa</th><th>Huevos/día</th><th>Huevos/año</th></tr></thead>
                <tbody>
                  {(['conservador', 'esperado', 'optimista'] as const).map((k) => (
                    <tr key={k} className="border-t border-cream-200">
                      <td className="py-1 capitalize">{k}</td><td>{fmtPercent(scen[k].rate)}</td>
                      <td>{fmtNumber(scen[k].daily)}</td><td>{fmtNumber(scen[k].annual, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!estimate.isManual && (
              <p className="mt-2 text-xs text-earth-700">
                Factores de hoy: edad {fmtPercent(estimate.components.age)} · luz {fmtNumber(estimate.components.daylightHours)} h
                (×{fmtNumber(estimate.components.light, 2)}) · temperatura ×{fmtNumber(estimate.components.temperature, 2)}{' '}
                (sin dato de temperatura) · estado ×{fmtNumber(estimate.components.condition, 2)}. Son estimaciones orientativas, no mediciones.
              </p>
            )}
          </>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onChange}>Altas / bajas</Button>
        <Button variant="secondary" onClick={onEdit}>Editar</Button>
        <Button variant="danger" disabled={del.isPending}
          onClick={() => { if (confirm(`¿Eliminar el lote "${flock.name}" y todos sus registros de huevos? No se puede deshacer.`)) del.mutate() }}>
          Eliminar
        </Button>
      </div>
      {del.error && <div className="mt-2"><Alert tone="alert">{(del.error as Error).message}</Alert></div>}

      {history.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-olive-700">Historial de gallinas ({history.length})</summary>
          <ul className="mt-2 space-y-1">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between border-b border-cream-200 py-1">
                <span>{formatDate(h.change_date)} · {reasonLabels[h.reason]}{h.notes ? ` · ${h.notes}` : ''}</span>
                <span>{h.delta > 0 ? '+' : ''}{h.delta} → {h.count_after}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  )
}

const Info = ({ label, value }: { label: string; value: string }) => (
  <div><dt className="text-xs text-earth-700">{label}</dt><dd className="font-medium">{value}</dd></div>
)
const Big = ({ label, v }: { label: string; v: number }) => (
  <div className="rounded-lg bg-cream-50 p-2"><div className="text-xs text-earth-700">{label}</div><div className="text-lg font-semibold">{fmtNumber(v, v < 100 ? 1 : 0)}</div><div className="text-xs text-earth-700">huevos</div></div>
)

const optNum = { setValueAs: (v: string) => (v === '' || v == null ? undefined : Number(v)) }

function FlockFormCard({ flock, onDone }: { flock: Flock | null; onDone: () => void }) {
  const qc = useQueryClient()
  const { register, handleSubmit, formState: { errors } } = useForm<FlockForm>({
    resolver: zodResolver(flockFormSchema),
    defaultValues: flock ? {
      name: flock.name, breed: flock.breed, breed_profile: flock.breed_profile, hen_count: flock.hen_count,
      unproductive_count: flock.unproductive_count, birth_date: flock.birth_date ?? '', laying_start_date: flock.laying_start_date ?? '',
      farm_type: flock.farm_type, status: flock.status, condition_factor: flock.condition_factor,
      laying_rate_manual_pct: flock.laying_rate_manual == null ? undefined : Math.round(flock.laying_rate_manual * 1000) / 10,
      notes: flock.notes ?? '',
    } : {
      name: '', breed: '', breed_profile: 'hibrida_comercial', hen_count: 0, unproductive_count: 0, birth_date: '',
      laying_start_date: '', farm_type: 'campera', status: 'produccion', condition_factor: 1, notes: '',
    },
  })
  const save = useMutation({
    mutationFn: async (v: FlockForm) => { if (flock) await updateFlock(flock.id, v); else await createFlock(v) },
    onSuccess: () => { qc.invalidateQueries(); onDone() },
  })

  return (
    <Card title={flock ? `Editar ${flock.name}` : 'Nuevo lote'}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-3 sm:grid-cols-2" noValidate>
        <Field label="Nombre del lote" error={errors.name?.message}><Input {...register('name')} placeholder="Ej.: Gallinero principal" /></Field>
        <Field label="Raza o estirpe" error={errors.breed?.message}><Input {...register('breed')} placeholder="Ej.: ISA Brown" /></Field>
        <Field label="Perfil de puesta" hint="Define la curva de puesta usada en las predicciones.">
          <Select {...register('breed_profile')}>{BREED_PROFILE_LIST.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</Select>
        </Field>
        <Field label="Número de gallinas" error={errors.hen_count?.message} hint={flock ? 'Se modifica con "Altas / bajas".' : undefined}>
          <Input type="number" inputMode="numeric" min={0} readOnly={Boolean(flock)} {...register('hen_count', { valueAsNumber: true })} />
        </Field>
        <Field label="Gallinas temporalmente improductivas" error={errors.unproductive_count?.message} hint="Mudas, cluecas, enfermas…">
          <Input type="number" inputMode="numeric" min={0} {...register('unproductive_count', { valueAsNumber: true })} />
        </Field>
        <Field label="Fecha de nacimiento" error={errors.birth_date?.message}><Input type="date" {...register('birth_date')} /></Field>
        {!flock && (
          <Field label="…o edad actual (meses)" error={errors.age_months?.message} hint="Se usa si no conoces la fecha de nacimiento.">
            <Input type="number" step="0.5" min={0} {...register('age_months', optNum)} />
          </Field>
        )}
        <Field label="Inicio de puesta" error={errors.laying_start_date?.message}><Input type="date" {...register('laying_start_date')} /></Field>
        <Field label="Tipo de explotación"><Select {...register('farm_type')}>{Object.entries(farmLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Estado"><Select {...register('status')}>{Object.entries(statusLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Estado nutricional y sanitario" error={errors.condition_factor?.message}>
          <Select {...register('condition_factor', { valueAsNumber: true })}>
            <option value={1}>Bueno (sin penalización)</option><option value={0.9}>Regular (−10 %)</option><option value={0.75}>Deficiente (−25 %)</option>
          </Select>
        </Field>
        <Field label="Tasa de puesta manual (%)" error={errors.laying_rate_manual_pct?.message} hint="Opcional. Si tienes datos reales, sustituye al modelo.">
          <Input type="number" step="0.1" min={0} max={100} {...register('laying_rate_manual_pct', optNum)} />
        </Field>
        <div className="sm:col-span-2"><Field label="Observaciones"><Textarea {...register('notes')} /></Field></div>
        {save.error && <div className="sm:col-span-2"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={save.isPending}>Guardar</Button>
          <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
        </div>
      </form>
    </Card>
  )
}

function HenChangeCard({ flock, onDone }: { flock: Flock; onDone: () => void }) {
  const qc = useQueryClient()
  const { register, handleSubmit, formState: { errors } } = useForm<HenChangeForm>({
    resolver: zodResolver(henChangeSchema),
    defaultValues: { change_date: toISODate(), kind: 'incorporacion', amount: 1, notes: '' },
  })
  const save = useMutation({
    mutationFn: (v: HenChangeForm) => changeHenCount(flock, v),
    onSuccess: () => { qc.invalidateQueries(); onDone() },
  })
  return (
    <Card title={`Altas y bajas · ${flock.name} (ahora ${flock.hen_count})`}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-3 sm:grid-cols-3" noValidate>
        <Field label="Fecha" error={errors.change_date?.message}><Input type="date" {...register('change_date')} /></Field>
        <Field label="Tipo"><Select {...register('kind')}>
          <option value="incorporacion">Incorporación</option><option value="baja">Baja (retirada)</option><option value="mortalidad">Mortalidad</option>
        </Select></Field>
        <Field label="Cantidad" error={errors.amount?.message}><Input type="number" min={1} inputMode="numeric" {...register('amount', { valueAsNumber: true })} /></Field>
        <div className="sm:col-span-3"><Field label="Observaciones"><Input {...register('notes')} /></Field></div>
        {save.error && <div className="sm:col-span-3"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
        <div className="flex gap-2 sm:col-span-3">
          <Button type="submit" disabled={save.isPending}>Registrar</Button>
          <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
        </div>
      </form>
    </Card>
  )
}

function LatitudeCard({ latitude }: { latitude: number }) {
  const qc = useQueryClient()
  const [value, setValue] = useState(String(latitude))
  const save = useMutation({ mutationFn: () => updateLatitude(Number(value)), onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }) })
  const invalid = Number.isNaN(Number(value)) || Number(value) < -90 || Number(value) > 90
  return (
    <Card title="Ubicación de la explotación">
      <p className="mb-2 text-sm text-earth-700">La latitud se usa para calcular las horas de luz, que influyen en la puesta (Madrid ≈ 40,4).</p>
      <div className="flex items-end gap-2">
        <div className="w-40"><Field label="Latitud (°)" error={invalid ? 'Entre −90 y 90' : undefined}>
          <Input type="number" step="0.1" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field></div>
        <Button variant="secondary" disabled={invalid || save.isPending} onClick={() => save.mutate()}>Guardar</Button>
      </div>
      {save.error && <div className="mt-2"><Alert tone="alert">{(save.error as Error).message}</Alert></div>}
    </Card>
  )
}
