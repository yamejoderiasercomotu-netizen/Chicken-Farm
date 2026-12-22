import { PGlite, types } from '@electric-sql/pglite'

/**
 * Base de datos local: Postgres (PGlite, WebAssembly) guardado en IndexedDB del navegador.
 * Se reutilizan las mismas migraciones SQL (esquema, restricciones, triggers y funciones) que se validaron para Supabase.
 * No hay cuentas ni servidor: un único usuario local. Los datos viven SOLO en este dispositivo → ver copia de seguridad.
 */
export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000001'
export const DB_NAME = 'cfm-local'
export const DATA_DIR = `idb://${DB_NAME}`

const MIGRATIONS = import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Los valores salen como los daba la API REST (números como number, fechas como texto ISO) para no tocar el resto de la app. */
export const PARSERS = {
  [types.NUMERIC]: (v: string) => parseFloat(v),
  [types.INT8]: (v: string) => Number(v),
  [types.DATE]: (v: string) => v,
  [types.TIMESTAMPTZ]: (v: string) => new Date(v).toISOString(),
  [types.TIMESTAMP]: (v: string) => new Date(v.replace(' ', 'T') + 'Z').toISOString(),
}

export class DbLockedError extends Error {
  constructor() { super('La app ya está abierta en otra pestaña o ventana. Ciérrala y recarga esta.') }
}

function timeZoneSql(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return tz && /^[A-Za-z_/+\-0-9]+$/.test(tz) ? `set timezone to '${tz}'` : `set timezone to 'UTC'`
}

async function bootstrap(db: PGlite) {
  const hasAuth = (await db.query(`select 1 from pg_namespace where nspname = 'auth'`)).rows.length > 0
  if (!hasAuth) {
    // Sustitutos mínimos de lo que en Supabase aportan Auth y Storage: las migraciones los referencian.
    await db.exec(`
      create schema auth; create schema storage;
      create table auth.users (id uuid primary key default gen_random_uuid());
      create function auth.uid() returns uuid language sql stable as $$ select '${LOCAL_USER_ID}'::uuid $$;
      create table storage.buckets (id text primary key, name text, public boolean);
      create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
      create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    `)
  }
  await db.exec(`create schema if not exists app_meta; create table if not exists app_meta.migrations (name text primary key, applied_at timestamptz not null default now());`)
  const applied = new Set((await db.query<{ name: string }>(`select name from app_meta.migrations`)).rows.map((r) => r.name))
  const files = Object.keys(MIGRATIONS).sort()
  for (const path of files) {
    const name = path.split('/').pop()!
    if (applied.has(name)) continue
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[path]!)
      await tx.query(`insert into app_meta.migrations (name) values ($1)`, [name])
    })
  }
  // El usuario local se crea DESPUÉS de las migraciones: su alta dispara la creación de ajustes y materiales de referencia.
  const users = (await db.query<{ n: number }>(`select count(*)::int n from auth.users`)).rows[0]!.n
  if (users === 0) await db.query(`insert into auth.users (id) values ($1)`, [LOCAL_USER_ID])
}

/** Abre (y migra) una base. Con `dataDir` vacío es en memoria (tests). */
export async function createDb(opts: { dataDir?: string; loadDataDir?: Blob } = {}): Promise<PGlite> {
  const db = await PGlite.create({ dataDir: opts.dataDir, loadDataDir: opts.loadDataDir, parsers: PARSERS })
  await db.exec(timeZoneSql())
  await bootstrap(db)
  return db
}

let current: Promise<PGlite> | null = null
let injected: Promise<PGlite> | null = null

/** Para pruebas: sustituye la base por una en memoria. */
export function useDatabase(db: PGlite | null) { injected = db ? Promise.resolve(db) : null; current = null }

async function acquireLock() {
  // Dos pestañas escribiendo a la vez en el mismo almacenamiento lo corromperían. Web Locks solo existe en contextos seguros (HTTPS/localhost).
  if (typeof navigator === 'undefined' || !navigator.locks) return
  await new Promise<void>((resolve, reject) => {
    void navigator.locks.request('cfm-db-lock', { ifAvailable: true }, (lock) => {
      if (!lock) { reject(new DbLockedError()); return }
      resolve()
      return new Promise(() => { /* se mantiene mientras viva la pestaña */ })
    })
  })
}

export function getDb(): Promise<PGlite> {
  if (injected) return injected
  current ??= (async () => { await acquireLock(); return createDb({ dataDir: DATA_DIR }) })()
  current.catch(() => { current = null })
  return current
}

// ---------- copia de seguridad ----------
export async function exportBackup(): Promise<Blob> {
  const db = await getDb()
  await db.exec('checkpoint')
  return (await db.dumpDataDir('gzip')) as Blob
}

/** Comprueba que un archivo es una copia válida ANTES de tocar los datos actuales. */
export async function validateBackup(file: Blob): Promise<{ migrations: number }> {
  const probe = await PGlite.create({ loadDataDir: file, parsers: PARSERS })
  try {
    const n = (await probe.query<{ n: number }>(`select count(*)::int n from app_meta.migrations`)).rows[0]!.n
    const users = (await probe.query<{ n: number }>(`select count(*)::int n from public.chicken_groups`)).rows[0]!.n
    void users
    return { migrations: n }
  } finally { await probe.close() }
}

export async function restoreBackup(file: Blob) {
  await validateBackup(file)
  if (current) { try { await (await current).close() } catch { /* ya cerrada */ } }
  current = null
  await new Promise<void>((res, rej) => { const r = indexedDB.deleteDatabase(`/pglite/${DB_NAME}`); r.onsuccess = () => res(); r.onerror = () => rej(r.error); setTimeout(() => rej(new Error('No se pudo liberar el almacenamiento. Cierra otras pestañas de la app e inténtalo de nuevo.')), 15_000) })
  const db = await createDb({ dataDir: DATA_DIR, loadDataDir: file })
  await db.close()
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : null } catch { return null }
}
