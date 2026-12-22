import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Alert, Button, Card } from '@/components/ui'
import { exportBackup, requestPersistentStorage, restoreBackup, validateBackup } from '@/data/local/pg'
import { formatDate, toISODate } from '@/lib/dates'
import { getLastBackup, setLastBackup } from './lastBackup'

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`

export default function BackupPage() {
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn' | 'alert'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(getLastBackup())
  const file = useRef<HTMLInputElement>(null)

  const storage = useQuery({
    queryKey: ['storage-status'],
    queryFn: async () => {
      const est = await navigator.storage?.estimate?.()
      const persisted = (await navigator.storage?.persisted?.()) ?? null
      return { usage: est?.usage ?? null, quota: est?.quota ?? null, persisted }
    },
  })

  async function doExport() {
    setBusy(true); setMsg(null)
    try {
      const blob = await exportBackup()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `copia-gallinero-${toISODate()}.tar.gz`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      const now = new Date().toISOString(); setLastBackup(now); setLast(now)
      setMsg({ tone: 'info', text: `Copia descargada (${mb(blob.size)}). Guárdala fuera del dispositivo (nube, correo, ordenador).` })
    } catch (e) { setMsg({ tone: 'alert', text: `No se pudo crear la copia: ${(e as Error).message}` }) } finally { setBusy(false) }
  }

  async function doRestore(f: File) {
    setMsg(null)
    setBusy(true)
    try {
      await validateBackup(f)
    } catch {
      setBusy(false); setMsg({ tone: 'alert', text: 'Ese archivo no es una copia válida de esta aplicación. No se ha tocado nada.' }); return
    }
    if (!window.confirm('Se van a REEMPLAZAR todos los datos actuales por los de la copia. Esta acción no se puede deshacer (haz antes una copia si no estás seguro). ¿Continuar?')) { setBusy(false); return }
    try { await restoreBackup(f); window.location.assign('/') } catch (e) { setBusy(false); setMsg({ tone: 'alert', text: `No se pudo restaurar: ${(e as Error).message}` }) }
  }

  const s = storage.data
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold text-forest-700">Copia de seguridad</h1>
      <Alert tone="warn">
        Tus datos están <strong>solo en este dispositivo y este navegador</strong>. Si borras los datos del navegador, desinstalas la app o pierdes el móvil, se pierden. Haz copias con regularidad.
      </Alert>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Card title="Exportar">
        <p className="text-sm">Descarga todos tus datos en un archivo. Última copia: <strong>{last ? formatDate(last.slice(0, 10)) : 'nunca'}</strong>.</p>
        <Button className="mt-3" disabled={busy} onClick={doExport}>Descargar copia</Button>
      </Card>

      <Card title="Restaurar">
        <p className="text-sm">Sustituye los datos de este dispositivo por los de una copia (por ejemplo, para pasar la app de un móvil a otro).</p>
        <input ref={file} type="file" accept=".gz,.tar.gz,application/gzip" className="hidden" aria-label="Archivo de copia" onChange={(e) => { const f = e.target.files?.[0]; if (f) void doRestore(f); e.target.value = '' }} />
        <Button className="mt-3" variant="secondary" disabled={busy} onClick={() => file.current?.click()}>Elegir copia…</Button>
      </Card>

      <Card title="Almacenamiento en este dispositivo">
        {!s ? <p className="text-sm text-earth-700">Consultando…</p> : (
          <ul className="space-y-1 text-sm">
            <li>Espacio usado: {s.usage != null ? mb(s.usage) : 'no disponible'}{s.quota != null ? ` de ${mb(s.quota)} permitidos` : ''}.</li>
            <li>Protección contra borrado automático: <strong>{s.persisted == null ? 'el navegador no lo informa' : s.persisted ? 'activa' : 'no concedida'}</strong>.</li>
          </ul>
        )}
        {s?.persisted === false && (
          <div className="mt-2 space-y-2">
            <Alert tone="warn">Sin esta protección el navegador podría borrar los datos si el dispositivo se queda sin espacio. En iPhone/iPad, instala la app en la pantalla de inicio. En Chrome se concede al instalarla o usarla con frecuencia.</Alert>
            <Button variant="secondary" onClick={async () => { await requestPersistentStorage(); void storage.refetch() }}>Solicitar protección</Button>
          </div>
        )}
      </Card>
    </div>
  )
}
