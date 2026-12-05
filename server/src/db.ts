import { DatabaseSync } from "node:sqlite"

const LEGACY_TABLES = [
  "audit",
  "appointments",
  "day_closes",
  "expenses",
  "payments",
  "order_lines",
  "orders",
  "services",
  "rooms",
  "sessions",
  "users",
  "settings",
]

export function openDatabase(filename: string): DatabaseSync {
  const db = new DatabaseSync(filename)
  db.exec("PRAGMA foreign_keys = ON")
  if (filename !== ":memory:") db.exec("PRAGMA journal_mode = WAL")
  migrate(db)
  return db
}

export function migrate(db: DatabaseSync) {
  const legacy = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'`).get()
  if (legacy) {
    db.exec("PRAGMA foreign_keys = OFF")
    for (const name of LEGACY_TABLES) db.exec(`DROP TABLE IF EXISTS ${name}`)
    db.exec("PRAGMA foreign_keys = ON")
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS technicians (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      price_cents INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS clocks (
      id INTEGER PRIMARY KEY,
      occurred_on TEXT NOT NULL,
      technician_id INTEGER REFERENCES technicians(id),
      technician_name TEXT NOT NULL,
      service_id INTEGER REFERENCES services(id),
      service_name TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'meituan',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY,
      occurred_on TEXT NOT NULL,
      category TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `)
  const columns = db.prepare(`PRAGMA table_info(clocks)`).all() as Array<{ name: string }>
  if (!columns.some((column) => column.name === "source")) {
    db.exec(`ALTER TABLE clocks ADD COLUMN source TEXT NOT NULL DEFAULT 'meituan'`)
  }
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

export function ensureMenu(db: DatabaseSync) {
  const find = db.prepare(`SELECT id FROM services WHERE name = ?`)
  const insert = db.prepare(`INSERT INTO services (name, price_cents) VALUES (?, ?)`)
  const refresh = db.prepare(`UPDATE services SET price_cents = ?, active = 1 WHERE name = ?`)
  for (const [name, price] of MENU) {
    if (find.get(name)) refresh.run(price, name)
    else insert.run(name, price)
  }
  const detach = db.prepare(
    `UPDATE clocks SET service_id = NULL WHERE service_id IN (SELECT id FROM services WHERE name = ?)`,
  )
  const remove = db.prepare(`DELETE FROM services WHERE name = ?`)
  for (const name of RETIRED_SERVICES) {
    detach.run(name)
    remove.run(name)
  }
}

export const STAFF = ["千千", "婉婉", "老板"]
const RETIRED_STAFF = ["阿强", "阿美", "小周", "大海", "小林"]

export function ensureStaff(db: DatabaseSync) {
  const find = db.prepare(`SELECT id FROM technicians WHERE name = ?`)
  const insert = db.prepare(`INSERT INTO technicians (name) VALUES (?)`)
  const activate = db.prepare(`UPDATE technicians SET active = 1 WHERE name = ?`)
  for (const name of STAFF) {
    if (find.get(name)) activate.run(name)
    else insert.run(name)
  }
  const detach = db.prepare(
    `UPDATE clocks SET technician_id = NULL WHERE technician_id IN (SELECT id FROM technicians WHERE name = ?)`,
  )
  const remove = db.prepare(`DELETE FROM technicians WHERE name = ?`)
  for (const name of RETIRED_STAFF) {
    detach.run(name)
    remove.run(name)
  }
}

export function seed(db: DatabaseSync) {
  ensureStaff(db)
  ensureMenu(db)
}
