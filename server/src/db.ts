import { AsyncLocalStorage } from "node:async_hooks"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export type Db = {
  all<T>(sql: string, params?: unknown[]): Promise<T[]>
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>
  exec(sql: string): Promise<void>
}

type QueryResult = { rows: Record<string, unknown>[]; changes: number }
type Session = {
  query(sql: string, params: unknown[]): Promise<QueryResult>
  exec(sql: string): Promise<void>
}

const space = new AsyncLocalStorage<"public" | "preview">()

export function runInSpace<T>(stage: string, fn: () => Promise<T>): Promise<T> {
  return space.run(stage === "preview" ? "preview" : "public", fn)
}

function schemaName() {
  return space.getStore() ?? "public"
}

function statements(sql: string) {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
}

function migrationSql() {
  return readFileSync(path.join(process.cwd(), "migrations/001_shop.sql"), "utf8")
}

function normalize(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) out[key] = typeof value === "bigint" ? Number(value) : value
  return out
}

function wrap(open: (schema: "public" | "preview") => Session): Db {
  const session = () => open(schemaName())
  return {
    async all<T>(sql: string, params: unknown[] = []) {
      const result = await session().query(sql, params)
      return result.rows.map(normalize) as T[]
    },
    async get<T>(sql: string, params: unknown[] = []) {
      const rows = await this.all<T>(sql, params)
      return rows[0]
    },
    async run(sql: string, params: unknown[] = []) {
      const result = await session().query(sql, params)
      return { changes: result.changes }
    },
    async exec(sql: string) {
      await session().exec(sql)
    },
  }
}

type PgClient = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>
  release: () => void
}

function pgSession(connect: () => Promise<PgClient>): (schema: "public" | "preview") => Session {
  return (schema) => ({
    async query(sql, params) {
      const client = await connect()
      try {
        await client.query("begin")
        await client.query(`set local search_path to ${schema}`)
        const result = await client.query(sql, params)
        await client.query("commit")
        return { rows: result.rows, changes: result.rowCount ?? 0 }
      } catch (error) {
        await client.query("rollback").catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    },
    async exec(sql) {
      const client = await connect()
      try {
        await client.query("begin")
        await client.query(`set local search_path to ${schema}`)
        for (const statement of statements(sql)) await client.query(statement)
        await client.query("commit")
      } catch (error) {
        await client.query("rollback").catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    },
  })
}

type Pglite = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>
  exec: (sql: string) => Promise<unknown>
  transaction: <T>(fn: (tx: Pglite) => Promise<T>) => Promise<T>
}

function pgliteSession(client: Pglite): (schema: "public" | "preview") => Session {
  let chain = Promise.resolve()
  const serial = <T>(fn: () => Promise<T>) => {
    const run = chain.then(fn, fn)
    chain = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }
  return (schema) => ({
    query: (sql, params) =>
      serial(async () => {
        let result: { rows: Record<string, unknown>[]; affectedRows?: number } = { rows: [] }
        await client.transaction(async (tx) => {
          await tx.exec(`set local search_path to ${schema}`)
          result = await tx.query(sql, params)
        })
        return { rows: result.rows, changes: result.affectedRows ?? result.rows.length }
      }),
    exec: (sql) =>
      serial(async () => {
        await client.transaction(async (tx) => {
          await tx.exec(`set local search_path to ${schema}`)
          for (const statement of statements(sql)) await tx.exec(statement)
        })
      }),
  })
}

export async function applySchema(db: Db) {
  await db.exec(migrationSql())
}

async function syncSequences(db: Db) {
  for (const table of ["technicians", "services", "clocks", "expenses"]) {
    await db.run(
      `select setval(pg_get_serial_sequence('${table}', 'id'), coalesce((select max(id) from ${table}), 1), (select max(id) from ${table}) is not null)`,
    )
  }
}

async function importSqlite(db: Db) {
  const file = path.join(process.cwd(), "server/data/shop.db")
  if (!existsSync(file)) return
  const existing = await db.get<{ n: number }>("select count(*)::int as n from technicians")
  if (Number(existing?.n) > 0) return
  const { DatabaseSync } = await import("node:sqlite")
  const lite = new DatabaseSync(file, { readOnly: true })
  const hasClocks = lite.prepare(`select name from sqlite_master where type = 'table' and name = 'clocks'`).get()
  if (!hasClocks) {
    lite.close()
    return
  }
  const technicians = lite.prepare(`select id, name, active from technicians`).all() as Array<{
    id: number
    name: string
    active: number
  }>
  const services = lite.prepare(`select id, name, price_cents, active from services`).all() as Array<{
    id: number
    name: string
    price_cents: number
    active: number
  }>
  const clocks = lite.prepare(`select * from clocks`).all() as Array<Record<string, unknown>>
  const expenses = lite.prepare(`select * from expenses`).all() as Array<Record<string, unknown>>
  lite.close()
  for (const row of technicians) {
    await db.run(`insert into technicians (id, name, active) values ($1, $2, $3)`, [row.id, row.name, row.active])
  }
  for (const row of services) {
    await db.run(`insert into services (id, name, price_cents, active) values ($1, $2, $3, $4)`, [
      row.id,
      row.name,
      row.price_cents,
      row.active,
    ])
  }
  for (const row of clocks) {
    await db.run(
      `insert into clocks (id, occurred_on, technician_id, technician_name, service_id, service_name, amount_cents, source, note, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        row.id,
        row.occurred_on,
        row.technician_id,
        row.technician_name,
        row.service_id,
        row.service_name,
        row.amount_cents,
        row.source ?? "meituan",
        row.note ?? "",
        row.created_at,
      ],
    )
  }
  for (const row of expenses) {
    await db.run(
      `insert into expenses (id, occurred_on, category, amount_cents, note, created_at) values ($1, $2, $3, $4, $5, $6)`,
      [row.id, row.occurred_on, row.category, row.amount_cents, row.note ?? "", row.created_at],
    )
  }
  await syncSequences(db)
}

export const MENU: Array<[string, number]> = [
  ["【店长主推】三法深层SPA 120分钟", 97500],
  ["【手部体验】90分钟", 69500],
  ["【头等舱】60分钟", 69500],
  ["【门店必点】三法深层SPA 90分钟", 68700],
  ["精油SPA 90分钟", 62900],
  ["精油SPA 60分钟", 62900],
  ["古法足浴 80分钟", 39500],
  ["【门店必点】三法深层SPA 60分钟", 38700],
  ["意式芳香足疗 60分钟", 38700],
  ["养生精油SPA 30分钟", 21700],
  ["足疗90分钟+采耳", 18700],
  ["特惠精油SPA 90分钟", 17700],
  ["足疗60分钟+采耳", 15700],
  ["1小时足浴票+采耳", 5500],
  ["组合套餐", 5200],
]

const RETIRED_SERVICES = ["足疗", "中式推拿", "肩颈", "采耳", "精油SPA"]
export const STAFF = ["千千", "婉婉", "老板"]
const RETIRED_STAFF = ["阿强", "阿美", "小周", "大海", "小林"]

export async function ensureMenu(db: Db) {
  for (const [name, price] of MENU) {
    const found = await db.get(`select id from services where name = $1`, [name])
    if (!found) await db.run(`insert into services (name, price_cents) values ($1, $2)`, [name, price])
  }
  for (const name of RETIRED_SERVICES) {
    await db.run(`update clocks set service_id = null where service_id in (select id from services where name = $1)`, [name])
    await db.run(`delete from services where name = $1`, [name])
  }
}

export async function ensureStaff(db: Db) {
  for (const name of STAFF) {
    const found = await db.get(`select id from technicians where name = $1`, [name])
    if (!found) await db.run(`insert into technicians (name) values ($1)`, [name])
  }
  for (const name of RETIRED_STAFF) {
    await db.run(
      `update clocks set technician_id = null where technician_id in (select id from technicians where name = $1)`,
      [name],
    )
    await db.run(`delete from technicians where name = $1`, [name])
  }
}

export async function seed(db: Db) {
  await ensureStaff(db)
  await ensureMenu(db)
}

export async function openMemory(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite")
  return wrap(pgliteSession(new PGlite() as unknown as Pglite))
}

let opening: Promise<Db> | undefined
let previewReady: Promise<void> | undefined

export function getDb(): Promise<Db> {
  opening ??= openAppDb().catch((error: unknown) => {
    opening = undefined
    throw error
  })
  return opening
}

async function openAppDb(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim() ?? ""
  if (url !== "") {
    const { default: pg } = await import("pg")
    const pool = new pg.Pool({ connectionString: url, max: 5 })
    const connect = () => pool.connect() as Promise<PgClient>
    const db = wrap(pgSession(connect))
    const base = wrap(pgSession(connect))
    await runInSpace("production", async () => {
      await applySchema(base)
      await seed(base)
    })
    previewReady ??= runInSpace("preview", async () => {
      const client = await connect()
      try {
        await client.query("create schema if not exists preview")
      } finally {
        client.release()
      }
      await applySchema(db)
      await seed(db)
    }).catch((error: unknown) => {
      previewReady = undefined
      throw error
    })
    const ready = db
    const guarded = guardPreview(ready)
    return guarded
  }

  const { PGlite } = await import("@electric-sql/pglite")
  const dir = path.join(process.cwd(), "server/data/pglite")
  const db = wrap(pgliteSession(new PGlite(dir) as unknown as Pglite))
  await applySchema(db)
  await importSqlite(db)
  await seed(db)
  return db
}

function guardPreview(db: Db): Db {
  const wait = async () => {
    if (schemaName() === "preview" && previewReady) await previewReady
  }
  return {
    async all(sql, params) {
      await wait()
      return db.all(sql, params)
    },
    async get(sql, params) {
      await wait()
      return db.get(sql, params)
    },
    async run(sql, params) {
      await wait()
      return db.run(sql, params)
    },
    async exec(sql) {
      await wait()
      return db.exec(sql)
    },
  }
}
