import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from '@/components/Layout'
import { Alert, Button, Card } from '@/components/ui'
import { getDb, requestPersistentStorage } from '@/data/local/pg'

const CalendarPage = lazy(() => import('@/features/calendar/CalendarPage'))
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const EggsPage = lazy(() => import('@/features/eggs/EggsPage'))
const LitterPage = lazy(() => import('@/features/bedding/LitterPage'))
const FeedPage = lazy(() => import('@/features/feed/FeedPage'))
const FlocksPage = lazy(() => import('@/features/flocks/FlocksPage'))
const NutritionPage = lazy(() => import('@/features/nutrition/NutritionPage'))
const BackupPage = lazy(() => import('@/features/backup/BackupPage'))

// Solo en el build de pruebas E2E (VITE_E2E=1): permite sembrar datos de prueba. No existe en producción.
if (import.meta.env.VITE_E2E) (window as unknown as { __cfm: unknown }).__cfm = { getDb }

// Los datos son locales: no hay red de por medio, así que consultas y escrituras se ejecutan siempre.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5_000, networkMode: 'always' }, mutations: { networkMode: 'always' } } })

/** Abre la base de datos local antes de pintar nada. */
function DbGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | { error: string }>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    getDb().then(() => { if (alive) { setState('ready'); void requestPersistentStorage() } }, (e: Error) => { if (alive) setState({ error: e.message }) })
    return () => { alive = false }
  }, [attempt])
  if (state === 'loading') return <p className="p-6 text-sm text-earth-700">Abriendo tus datos…</p>
  if (state !== 'ready') {
    return (
      <main className="grid min-h-screen place-items-center p-4">
        <Card title="No se pudieron abrir los datos" className="max-w-md">
          <Alert tone="alert">{state.error}</Alert>
          <Button className="mt-3" onClick={() => { setState('loading'); setAttempt((a) => a + 1) }}>Reintentar</Button>
        </Card>
      </main>
    )
  }
  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DbGate>
        <BrowserRouter>
          <Suspense fallback={<p className="p-6 text-sm text-earth-700">Cargando…</p>}>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<DashboardPage />} />
                <Route path="gallinas" element={<FlocksPage />} />
                <Route path="huevos" element={<EggsPage />} />
                <Route path="pienso" element={<FeedPage />} />
                <Route path="analisis" element={<NutritionPage />} />
                <Route path="cama" element={<LitterPage />} />
                <Route path="calendario" element={<CalendarPage />} />
                <Route path="copia" element={<BackupPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </DbGate>
    </QueryClientProvider>
  )
}
