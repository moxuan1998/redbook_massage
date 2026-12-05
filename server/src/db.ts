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
}

export function seed(db: DatabaseSync) {
  const tech = db.prepare(`INSERT INTO technicians (name) VALUES (?)`)
  for (const name of ["阿强", "阿美", "小周", "大海"]) tech.run(name)
  const service = db.prepare(`INSERT INTO services (name, price_cents) VALUES (?, ?)`)
  for (const [name, price] of [
    ["足疗", 12800],
    ["中式推拿", 16800],
    ["肩颈", 9800],
    ["采耳", 6800],
    ["精油SPA", 29800],
  ] as const) {
    service.run(name, price)
  }
}
