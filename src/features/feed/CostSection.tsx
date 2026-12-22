import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, Stat } from '@/components/ui'
import type { EggCollection, FeedConsumption, FeedMovement, FeedPurchase } from '@/data/types'
import { costPerEgg, monthlySpend, stockHistory, weightedPricePerKg } from '@/domain/feed'
import { addDays, formatDate, toISODate } from '@/lib/dates'
import { fmtNumber } from '@/lib/format'

const eur = (n: number) => `${fmtNumber(n, 2)} €`

export default function CostSection({ purchases, movements, consumption, eggs }: {
  purchases: FeedPurchase[]; movements: FeedMovement[]; consumption: FeedConsumption[]; eggs: EggCollection[]
}) {
  const today = toISODate()
  const active = useMemo(() => purchases.filter((p) => !p.voided_at), [purchases])
  const spend = useMemo(() => monthlySpend(active.map((p) => ({ date: p.purchase_date, total: p.total_price })), 6, today), [active, today])
  const stock = useMemo(() => stockHistory(movements.map((m) => ({ date: m.movement_date, kg: m.quantity_kg })), addDays(today, -59), today), [movements, today])
  const price = weightedPricePerKg(active.map((p) => ({ quantityKg: p.quantity_kg, totalPrice: p.total_price })))
  const cpe = useMemo(() => {
    const kg: Record<string, number> = {}
    for (const c of consumption) kg[c.consumption_date] = (kg[c.consumption_date] ?? 0) + c.total_kg
    const usable: Record<string, number> = {}
    for (const e of eggs) usable[e.collection_date] = (usable[e.collection_date] ?? 0) + Math.max(0, e.collected - e.broken - e.defective)
    return costPerEgg(kg, usable, price)
  }, [consumption, eggs, price])

  const total6 = spend.reduce((s, m) => s + m.total, 0)
  return (
    <Card title="Costes y existencias">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Precio medio del pienso" value={price != null ? `${fmtNumber(price, 3)} €/kg` : '—'} hint="Media ponderada de compras no anuladas" />
        <Stat label="Gasto (6 meses)" value={eur(total6)} hint="Según fecha de compra" />
        <Stat label="Coste por huevo" value={cpe ? eur(cpe.costPerEgg) : '—'}
          hint={cpe ? `Solo pienso. ${cpe.days} días con consumo y huevos registrados` : 'Necesita días con consumo y recogida registrados'} />
      </div>
      <h3 className="mt-4 text-sm font-medium text-forest-700">Gasto mensual en pienso (€)</h3>
      <div className="h-56 w-full" role="img" aria-label="Gasto mensual en pienso">
        <ResponsiveContainer>
          <BarChart data={spend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ebe2cc" />
            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(v) => eur(Number(v))} />
            <Bar dataKey="total" name="Gasto" fill="#7d9238" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <h3 className="mt-4 text-sm font-medium text-forest-700">Existencias de pienso, últimos 60 días (kg, todos los tipos)</h3>
      <div className="h-56 w-full" role="img" aria-label="Existencias de pienso">
        <ResponsiveContainer>
          <LineChart data={stock} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ebe2cc" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d: string) => formatDate(d).slice(0, 6)} minTickGap={24} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip labelFormatter={(d) => formatDate(String(d))} formatter={(v) => `${fmtNumber(Number(v), 1)} kg`} />
            <Line type="stepAfter" dataKey="kg" name="Existencias" stroke="#2f4a2c" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-earth-700">El coste por huevo es una estimación que solo incluye el pienso (sin cama, agua, mano de obra ni amortización).</p>
    </Card>
  )
}
