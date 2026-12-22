import { getDb, LOCAL_USER_ID } from './pg'

/**
 * Mini constructor de consultas con la misma forma que usaba el cliente de Supabase (from/select/eq/order/insert/update/
 * delete/upsert/single/rpc), pero sobre la base local. Así los repositorios no cambian de lógica.
 */
export interface DbError { message: string; code?: string }
// El resultado imita al de la API REST: una lista de filas (o una fila con .single()). Se tipa laxo a propósito; los repositorios lo convierten a tipos concretos.
/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyRow = Record<string, any>
export type Data = AnyRow[] & AnyRow
export interface Result { data: Data; error: DbError | null }

type Row = Record<string, unknown>
const ID = /^[a-zA-Z_][a-zA-Z0-9_]*$/
const ident = (s: string) => { if (!ID.test(s)) throw new Error(`Identificador no válido: ${s}`); return `"${s}"` }
const cols = (s: string) => (s.trim() === '*' ? '*' : s.split(',').map((c) => ident(c.trim())).join(', '))
const param = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)

function toError(e: unknown): DbError {
  const x = e as { message?: string; code?: string }
  return { message: x.message ?? String(e), code: x.code }
}

type Op = 'select' | 'insert' | 'update' | 'delete' | 'upsert'

class Query implements PromiseLike<Result> {
  private op: Op = 'select'
  private columns = '*'
  private where: { col: string; vals: unknown[] }[] = []
  private sort: { col: string; asc: boolean }[] = []
  private rows: Row[] = []
  private patch: Row = {}
  private returning = false
  private mode: 'many' | 'single' | 'maybe' = 'many'
  private conflict: string[] = []
  private ignoreDuplicates = false

  private table: string
  constructor(table: string) { ident(table); this.table = table }

  select(c = '*') { if (this.op === 'select') this.columns = c; else { this.returning = true; this.columns = c } return this }
  insert(v: Row | Row[]) { this.op = 'insert'; this.rows = ([] as Row[]).concat(v); return this }
  upsert(v: Row | Row[], o: { onConflict: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert'; this.rows = ([] as Row[]).concat(v); this.conflict = o.onConflict.split(',').map((c) => c.trim()); this.ignoreDuplicates = !!o.ignoreDuplicates; return this
  }
  update(v: Row) { this.op = 'update'; this.patch = v; return this }
  delete() { this.op = 'delete'; return this }
  eq(col: string, v: unknown) { this.where.push({ col, vals: [v] }); return this }
  in(col: string, vs: unknown[]) { this.where.push({ col, vals: vs }); return this }
  order(col: string, o?: { ascending?: boolean }) { this.sort.push({ col, asc: o?.ascending ?? true }); return this }
  single() { this.mode = 'single'; return this }
  maybeSingle() { this.mode = 'maybe'; return this }

  then<A = Result, B = never>(f?: ((v: Result) => A | PromiseLike<A>) | null, r?: ((e: unknown) => B | PromiseLike<B>) | null) { return this.run().then(f, r) }

  private async run(): Promise<Result> {
    try {
      const db = await getDb()
      const args: unknown[] = []
      const p = (v: unknown) => { args.push(param(v)); return `$${args.length}` }
      const whereSql = () => this.where.length
        ? ' where ' + this.where.map((w) => (w.vals.length === 1 ? `${ident(w.col)} = ${p(w.vals[0])}` : w.vals.length === 0 ? 'false' : `${ident(w.col)} in (${w.vals.map(p).join(', ')})`)).join(' and ')
        : ''
      const t = `public.${ident(this.table)}`
      let sql: string
      let returns = true
      if (this.op === 'select') {
        sql = `select ${cols(this.columns)} from ${t}${whereSql()}${this.sort.length ? ' order by ' + this.sort.map((s) => `${ident(s.col)} ${s.asc ? 'asc' : 'desc'}`).join(', ') : ''}`
      } else if (this.op === 'insert' || this.op === 'upsert') {
        const keys = Object.keys(this.rows[0] ?? {})
        if (keys.length === 0 || this.rows.length === 0) throw new Error('Sin datos que insertar')
        const values = this.rows.map((r) => `(${keys.map((k) => (r[k] === undefined ? 'default' : p(r[k]))).join(', ')})`).join(', ')
        sql = `insert into ${t} (${keys.map(ident).join(', ')}) values ${values}`
        if (this.op === 'upsert') {
          const upd = keys.filter((k) => !this.conflict.includes(k))
          sql += ` on conflict (${this.conflict.map(ident).join(', ')}) ` + (this.ignoreDuplicates || upd.length === 0 ? 'do nothing' : `do update set ${upd.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`)
        }
        returns = this.returning
        if (returns) sql += ` returning ${cols(this.columns)}`
      } else if (this.op === 'update') {
        const keys = Object.keys(this.patch).filter((k) => this.patch[k] !== undefined)
        if (keys.length === 0) throw new Error('Sin cambios que guardar')
        sql = `update ${t} set ${keys.map((k) => `${ident(k)} = ${p(this.patch[k])}`).join(', ')}${whereSql()}`
        returns = this.returning
        if (returns) sql += ` returning ${cols(this.columns)}`
      } else {
        sql = `delete from ${t}${whereSql()}`
        returns = this.returning
        if (returns) sql += ` returning ${cols(this.columns)}`
      }
      const res = await db.query<Row>(sql, args)
      const rows = res.rows
      if (!returns) return { data: null as unknown as Data, error: null }
      if (this.mode === 'many') return { data: rows as Data, error: null }
      if (rows.length === 1) return { data: rows[0] as Data, error: null }
      if (rows.length === 0 && this.mode === 'maybe') return { data: null as unknown as Data, error: null }
      return { data: null as unknown as Data, error: { code: 'PGRST116', message: rows.length === 0 ? 'No se encontró el registro.' : 'Se esperaba un solo registro.' } }
    } catch (e) {
      return { data: null as unknown as Data, error: toError(e) }
    }
  }
}

export const localDb = {
  from: (table: string) => new Query(table),
  async rpc(fn: string, args: Row = {}): Promise<Result> {
    try {
      const db = await getDb()
      const keys = Object.keys(args)
      const named = keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')
      const res = await db.query<{ r: unknown }>(`select public.${ident(fn)}(${named}) as r`, keys.map((k) => param(args[k])))
      return { data: (res.rows[0]?.r ?? null) as Data, error: null }
    } catch (e) { return { data: null as unknown as Data, error: toError(e) } }
  },
  /** Siempre hay un único usuario local. */
  auth: { getUser: async () => ({ data: { user: { id: LOCAL_USER_ID } }, error: null }) },
}
