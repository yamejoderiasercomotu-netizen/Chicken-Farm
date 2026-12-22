import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@/components/ui'
import { deleteAnalysis, listAnalyses, listFeedTypes, saveAnalysis } from '@/data/repositories'
import { analysisFormSchema, type AnalysisForm } from '@/data/schemas'
import type { FeedAnalysisRow } from '@/data/types'
import {
  CATEGORY_LABELS, emptyComposition, evaluateFeed, NUTRIENTS, STAGE_LABELS,
  type Composition, type Evaluation, type NutrientKey, type Origin, type Stage,
} from '@/domain/nutrition'
import { PHOTO_ANALYSIS } from '@/services/ai'
import { formatDate } from '@/lib/dates'
import { fmtNumber } from '@/lib/format'

const KEYS = Object.keys(NUTRIENTS) as NutrientKey[]
const FIELD_KEYS = [...KEYS, 'ash'] as const
const catStyle = {
  optimo: 'bg-olive-100 text-olive-700', aceptable: 'bg-amber-100 text-warn-500',
  incompleto: 'bg-cream-200 text-earth-700', no_recomendado: 'bg-orange-100 text-alert-500',
}
const verdictLabel = { adecuado: 'Adecuado', bajo: 'Bajo', muy_bajo: 'Muy bajo', alto: 'Alto', muy_alto: 'Muy alto', sin_dato: 'Sin dato' }

const blank: AnalysisForm = {
  product_name: '', stage: 'puesta', feed_type_id: '', additives: '', ingredients: [],
  protein: null, energy: null, calcium: null, phosphorus: null, lysine: null, methionine: null, fiber: null, sodium: null, fat: null, ash: null,
}

export default function NutritionPage() {
  const qc = useQueryClient()
  const types = useQuery({ queryKey: ['feed-types'], queryFn: listFeedTypes })
  const analyses = useQuery({ queryKey: ['analyses'], queryFn: listAnalyses })
  const [origins, setOrigins] = useState<Record<string, Origin>>({})
  const [picked, setPicked] = useState<string[]>([])

  const { register, handleSubmit, watch, reset, control, formState: { errors } } = useForm<AnalysisForm>({
    resolver: zodResolver(analysisFormSchema), defaultValues: blank,
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'ingredients' })
  const values = watch()

  const { composition, ingredientsIn, additives } = useMemo(() => {
    const comp = emptyComposition()
    for (const k of FIELD_KEYS) {
      const raw = values[k as keyof AnalysisForm] as number | null | undefined
      const ok = typeof raw === 'number' && Number.isFinite(raw)
      comp[k as keyof Composition] = ok ? { value: raw, origin: origins[k] === 'inferido' ? 'inferido' : 'declarado' } : { value: null, origin: 'desconocido' }
    }
    return {
      composition: comp,
      ingredientsIn: (values.ingredients ?? []).filter((i) => i?.name?.trim()).map((i) => ({
        name: i.name.trim(), inclusionPct: typeof i.inclusion_pct === 'number' && Number.isFinite(i.inclusion_pct) ? i.inclusion_pct : null, origin: 'declarado' as const,
      })),
      additives: (values.additives ?? '').split(/[,;\n]/).map((a) => a.trim()).filter(Boolean),
    }
  }, [values, origins])

  const evaluation: Evaluation = useMemo(
    () => evaluateFeed({ stage: values.stage as Stage, composition, ingredients: ingredientsIn, additives }),
    [values.stage, composition, ingredientsIn, additives],
  )
  const hasAnyData = KEYS.some((k) => composition[k].value != null)

  const save = useMutation({
    mutationFn: (v: AnalysisForm) => saveAnalysis({
      productName: v.product_name, stage: v.stage, feedTypeId: v.feed_type_id || null,
      extracted: { ...composition, additives },
      score: evaluation.score, category: evaluation.category,
      findings: { strengths: evaluation.strengths, deficiencies: evaluation.deficiencies, excesses: evaluation.excesses, attention: evaluation.attention, recommendations: evaluation.recommendations, notes: evaluation.notes, confidence: evaluation.confidence, coverage: evaluation.coverage },
      ingredients: ingredientsIn.map((i) => ({ name: i.name, inclusion_pct: i.inclusionPct, origin: i.origin })),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['analyses'] }); reset(blank); setOrigins({}) },
  })
  const del = useMutation({ mutationFn: deleteAnalysis, onSuccess: () => qc.invalidateQueries({ queryKey: ['analyses'] }) })

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Análisis nutricional</h1>
      <PhotoNotice />

      <Card title="Datos de la etiqueta">
        <p className="mb-3 text-sm text-earth-700">
          Transcribe solo lo que aparece en la etiqueta o la ficha técnica. Deja en blanco lo que no figure: no se supondrá ningún valor.
          Si un dato lo estimas tú (no está impreso), márcalo como «inferido».
        </p>
        <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nombre del pienso" error={errors.product_name?.message}><Input {...register('product_name')} placeholder="Ej.: Puesta 17 % marca X" /></Field>
            <Field label="Etapa a evaluar"><Select {...register('stage')}>{Object.entries(STAGE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Vincular a un pienso (opcional)"><Select {...register('feed_type_id')}><option value="">Ninguno</option>{(types.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {FIELD_KEYS.map((k) => {
              const label = k === 'ash' ? 'Cenizas brutas' : NUTRIENTS[k].label
              const unit = k === 'ash' ? '%' : NUTRIENTS[k].unit
              const err = errors[k as keyof AnalysisForm]?.message as string | undefined
              return (
                <div key={k}>
                  <Field label={`${label} (${unit})`} error={err}>
                    <Input type="number" step="any" inputMode="decimal" {...register(k as keyof AnalysisForm, { setValueAs: (v) => (v === '' || v == null ? null : Number(v)) })} />
                  </Field>
                  <label className="mt-1 flex items-center gap-1 text-xs text-earth-700">
                    <input type="checkbox" checked={origins[k] === 'inferido'} onChange={(e) => setOrigins((o) => ({ ...o, [k]: e.target.checked ? 'inferido' : 'declarado' }))} />
                    Dato inferido (no impreso)
                  </label>
                </div>
              )
            })}
          </div>
          <p className="text-xs text-earth-700">Energía en kcal/kg (si viene en MJ/kg, multiplica por 239). Los aminoácidos solo se evalúan si figuran en la etiqueta.</p>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium text-forest-700">Ingredientes (en el orden de la etiqueta)</span>
              <Button type="button" variant="secondary" className="min-h-8" onClick={() => append({ name: '', inclusion_pct: null })}>Añadir</Button>
            </div>
            {fields.length === 0 && <p className="text-xs text-earth-700">Opcional. Sirve para detectar ingredientes que merecen atención.</p>}
            <div className="space-y-2">
              {fields.map((f, i) => (
                <div key={f.id} className="flex items-start gap-2">
                  <div className="flex-1"><Input aria-label={`Ingrediente ${i + 1}`} placeholder="Ingrediente" {...register(`ingredients.${i}.name`)} /></div>
                  <div className="w-28"><Input aria-label={`Inclusión ${i + 1} (%)`} type="number" step="any" placeholder="% (si consta)" {...register(`ingredients.${i}.inclusion_pct`, { setValueAs: (v) => (v === '' || v == null ? null : Number(v)) })} /></div>
                  <Button type="button" variant="danger" className="min-h-10 px-3" aria-label="Quitar ingrediente" onClick={() => remove(i)}>×</Button>
                </div>
              ))}
            </div>
          </div>

          <Field label="Aditivos (separados por comas)" hint="Ej.: vitamina D3, fitasa, salinomicina"><Textarea {...register('additives')} /></Field>

          {save.error && <Alert tone="alert">{(save.error as Error).message}</Alert>}
          <Button type="submit" disabled={save.isPending || !hasAnyData}>Guardar análisis</Button>
          {!hasAnyData && <span className="ml-2 text-xs text-earth-700">Introduce al menos un dato nutricional.</span>}
        </form>
      </Card>

      {hasAnyData && <EvaluationView e={evaluation} />}

      <HistoryCard rows={analyses.data ?? []} loading={analyses.isLoading} error={analyses.error as Error | null}
        picked={picked} setPicked={setPicked} onDelete={(id) => del.mutate(id)} deleting={del.isPending} />
    </div>
  )
}

function PhotoNotice() {
  if (PHOTO_ANALYSIS.available) return null
  return (
    <Alert tone="warn">
      <strong>Análisis fotográfico no disponible.</strong> {PHOTO_ANALYSIS.reason} Copia los datos de la etiqueta en el formulario: la evaluación funciona igual.
    </Alert>
  )
}

function EvaluationView({ e }: { e: Evaluation }) {
  return (
    <Card title="Evaluación">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${catStyle[e.category]}`}>{CATEGORY_LABELS[e.category]}</span>
        <span className="text-2xl font-semibold">{e.score != null ? `${fmtNumber(e.score, 0)}/100` : '—'}</span>
        <span className="text-xs text-earth-700">Puntuación orientativa · confianza {e.confidence} · datos evaluados {fmtNumber(e.coverage * 100, 0)} %</span>
      </div>
      {e.notes.map((n) => <p key={n} className="mt-2 text-sm text-earth-700">{n}</p>)}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="text-xs text-earth-700"><th className="py-1">Nutriente</th><th>Valor</th><th>Referencia</th><th>Resultado</th><th>Origen</th></tr></thead>
          <tbody>
            {e.nutrients.map((n) => (
              <tr key={n.key} className="border-t border-cream-200">
                <td className="py-1">{n.label}</td>
                <td>{n.value != null ? `${fmtNumber(n.value, 2)} ${n.unit}` : '—'}</td>
                <td className="text-earth-700">{fmtNumber(n.range.optMin, 2)}–{fmtNumber(n.range.optMax, 2)} {n.unit}</td>
                <td className={n.verdict === 'adecuado' ? 'text-olive-700' : n.verdict === 'sin_dato' ? 'text-earth-700' : n.verdict.startsWith('muy') ? 'text-alert-500' : 'text-warn-500'}>{verdictLabel[n.verdict]}</td>
                <td className="text-earth-700">{n.origin === 'desconocido' ? 'Desconocido' : n.origin === 'inferido' ? 'Inferido' : 'Declarado'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-earth-700">Las referencias son rangos orientativos por etapa; contrástalos con la guía de tu estirpe.</p>

      <Section title="Puntos fuertes" items={e.strengths} />
      <Section title="Deficiencias detectadas" items={e.deficiencies} tone="warn" />
      <Section title="Posibles excesos" items={e.excesses} tone="warn" />
      {e.attention.length > 0 && (
        <div className="mt-3">
          <h3 className="text-sm font-semibold text-forest-700">Ingredientes y aditivos que merecen atención</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {e.attention.map((a) => <li key={a.label}><strong className={a.severity === 'critico' ? 'text-alert-500' : 'text-warn-500'}>{a.label}:</strong> {a.note}</li>)}
          </ul>
        </div>
      )}
      <Section title="Recomendaciones" items={e.recommendations} />
    </Card>
  )
}

function Section({ title, items, tone }: { title: string; items: string[]; tone?: 'warn' }) {
  if (items.length === 0) return null
  return (
    <div className="mt-3">
      <h3 className={`text-sm font-semibold ${tone === 'warn' ? 'text-warn-500' : 'text-forest-700'}`}>{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((i) => <li key={i}>{i}</li>)}</ul>
    </div>
  )
}

function HistoryCard({ rows, loading, error, picked, setPicked, onDelete, deleting }: {
  rows: FeedAnalysisRow[]; loading: boolean; error: Error | null; picked: string[]; setPicked: (p: string[]) => void
  onDelete: (id: string) => void; deleting: boolean
}) {
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id].slice(-3))
  const compare = rows.filter((r) => picked.includes(r.id))
  return (
    <Card title="Historial de análisis">
      {loading && <p className="text-sm text-earth-700">Cargando…</p>}
      {error && <Alert tone="alert">{error.message}</Alert>}
      {!loading && rows.length === 0 && <p className="text-sm text-earth-700">Aún no has guardado ningún análisis.</p>}
      <ul className="divide-y divide-cream-200">
        {rows.map((r) => (
          <li key={r.id} className="py-2 text-sm">
            <div className="flex items-center gap-2">
              <input type="checkbox" aria-label={`Comparar ${r.product_name}`} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} />
              <span className="flex-1 font-medium">{r.product_name}</span>
              {r.category && <span className={`rounded-full px-2 py-0.5 text-xs ${catStyle[r.category]}`}>{CATEGORY_LABELS[r.category]}</span>}
              <span className="w-14 text-right">{r.score != null ? `${fmtNumber(r.score, 0)}/100` : '—'}</span>
            </div>
            <div className="ml-6 flex items-center justify-between text-xs text-earth-700">
              <span>{formatDate(r.created_at.slice(0, 10))} · {STAGE_LABELS[r.target_stage].split(' (')[0]}{r.ingredients.length ? ` · ${r.ingredients.length} ingredientes` : ''}</span>
              <button className="text-alert-500 underline" disabled={deleting} onClick={() => { if (confirm(`¿Eliminar el análisis de "${r.product_name}"?`)) onDelete(r.id) }}>Eliminar</button>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > 1 && <p className="mt-2 text-xs text-earth-700">Marca hasta 3 análisis para compararlos.</p>}
      {compare.length >= 2 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-xs text-earth-700"><th className="py-1" />{compare.map((r) => <th key={r.id}>{r.product_name}</th>)}</tr></thead>
            <tbody>
              <tr className="border-t border-cream-200"><td className="py-1">Puntuación</td>{compare.map((r) => <td key={r.id}>{r.score != null ? fmtNumber(r.score, 0) : '—'}</td>)}</tr>
              <tr className="border-t border-cream-200"><td className="py-1">Categoría</td>{compare.map((r) => <td key={r.id}>{r.category ? CATEGORY_LABELS[r.category] : '—'}</td>)}</tr>
              {KEYS.map((k) => (
                <tr key={k} className="border-t border-cream-200">
                  <td className="py-1">{NUTRIENTS[k].label} ({NUTRIENTS[k].unit})</td>
                  {compare.map((r) => { const f = r.extracted?.[k]; return <td key={r.id}>{f?.value != null ? `${fmtNumber(f.value, 2)}${f.origin === 'inferido' ? ' *' : ''}` : '—'}</td> })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-earth-700">* dato inferido. — sin dato. Compara solo análisis de la misma etapa.</p>
        </div>
      )}
    </Card>
  )
}
