import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { aggregatePoints, type DayPoint } from '@/domain/eggs'
import { formatDate } from '@/lib/dates'

export type Granularity = 'day' | 'week' | 'month'

export default function ProductionChart({ points, granularity }: { points: DayPoint[]; granularity: Granularity }) {
  const data =
    granularity === 'day'
      ? points.map((p) => ({
          label: formatDate(p.date).slice(0, 6),
          recogidos: p.collected,
          previstos: p.expected == null ? null : Number(p.expected.toFixed(2)),
          puesta: p.collected != null && p.hens > 0 ? Number(((p.collected / p.hens) * 100).toFixed(1)) : null,
        }))
      : aggregatePoints(points, granularity).map((a) => ({
          label: granularity === 'week' ? `Sem. ${formatDate(a.key).slice(0, 6)}` : a.key,
          recogidos: a.collected,
          previstos: a.expected == null ? null : Number(a.expected.toFixed(1)),
          puesta: a.realRate == null ? null : Number((a.realRate * 100).toFixed(1)),
        }))

  if (data.every((d) => d.recogidos == null && d.previstos == null)) {
    return <p className="py-8 text-center text-sm text-earth-700">Aún no hay datos para mostrar.</p>
  }

  return (
    <div className="h-72 w-full" role="img" aria-label="Huevos previstos frente a recogidos">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ebe2cc" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
          <YAxis yAxisId="eggs" tick={{ fontSize: 11 }} allowDecimals={false} />
          <YAxis yAxisId="pct" orientation="right" tick={{ fontSize: 11 }} unit="%" domain={[0, 100]} />
          <Tooltip />
          <Legend />
          <Bar yAxisId="eggs" dataKey="recogidos" name="Recogidos" fill="#7d9238" radius={[3, 3, 0, 0]} />
          <Line yAxisId="eggs" dataKey="previstos" name="Previstos" stroke="#9a6b3f" strokeWidth={2} dot={false} connectNulls={false} />
          <Line yAxisId="pct" dataKey="puesta" name="% puesta real" stroke="#2f4a2c" strokeDasharray="4 3" dot={false} connectNulls={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
