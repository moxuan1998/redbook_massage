import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto"
import { DatabaseSync } from "node:sqlite"

import { addCalendarDays, shanghaiDate } from "./dates.js"
import { commissionCents } from "./money.js"

export type Role = "boss" | "front" | "tech"

export type User = {
  id: number
  username: string
  name: string
  role: Role
  active: number
}

export function openDatabase(filename: string): DatabaseSync {
  const db = new DatabaseSync(filename)
  db.exec("PRAGMA foreign_keys = ON")
  if (filename !== ":memory:") db.exec("PRAGMA journal_mode = WAL")
  migrate(db)
  return db
}

export function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('boss','front','tech')),
      pin_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT '普通',
      sort INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      commission_type TEXT NOT NULL CHECK(commission_type IN ('fixed','percent')),
      commission_queue INTEGER NOT NULL,
      commission_point INTEGER NOT NULL,
      commission_extra INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY,
      room_id INTEGER REFERENCES rooms(id),
      status TEXT NOT NULL CHECK(status IN ('open','paid','void')),
      opened_at TEXT NOT NULL,
      closed_at TEXT,
      paid_on TEXT,
      list_cents INTEGER NOT NULL DEFAULT 0,
      received_cents INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      after_close INTEGER NOT NULL DEFAULT 0,
      void_reason TEXT,
      voided_at TEXT,
      voided_by INTEGER REFERENCES users(id),
      opened_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS order_lines (
      id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      service_id INTEGER REFERENCES services(id),
      technician_id INTEGER NOT NULL REFERENCES users(id),
      clock_type TEXT NOT NULL CHECK(clock_type IN ('queue','point','extra')),
      name TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      commission_cents INTEGER NOT NULL,
      started_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id),
      method TEXT NOT NULL,
      amount_cents INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      method TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      occurred_on TEXT NOT NULL,
      created_at TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id),
      voided_at TEXT,
      void_reason TEXT,
      voided_by INTEGER REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS day_closes (
      id INTEGER PRIMARY KEY,
      day TEXT NOT NULL UNIQUE,
      closed_at TEXT NOT NULL,
      closed_by INTEGER REFERENCES users(id),
      snapshot_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY,
      technician_id INTEGER NOT NULL REFERENCES users(id),
      service_id INTEGER NOT NULL REFERENCES services(id),
      guest_name TEXT NOT NULL DEFAULT '',
      clock_type TEXT NOT NULL CHECK(clock_type IN ('queue','point','extra')),
      start_at TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      day TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('booked','in_service','done','cancelled')),
      order_id INTEGER REFERENCES orders(id),
      room_id INTEGER REFERENCES rooms(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY,
      at TEXT NOT NULL,
      actor_id INTEGER,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      reason TEXT NOT NULL DEFAULT '',
      data_json TEXT NOT NULL DEFAULT '{}'
    );
  `)
  relaxOrderRoom(db)
}

function relaxOrderRoom(db: DatabaseSync) {
  const columns = db.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string; notnull: number }>
  const room = columns.find((column) => column.name === "room_id")
  if (!room || room.notnull === 0) return
  db.exec("PRAGMA foreign_keys = OFF")
  db.exec(`
    CREATE TABLE orders_relaxed (
      id INTEGER PRIMARY KEY,
      room_id INTEGER REFERENCES rooms(id),
      status TEXT NOT NULL CHECK(status IN ('open','paid','void')),
      opened_at TEXT NOT NULL,
      closed_at TEXT,
      paid_on TEXT,
      list_cents INTEGER NOT NULL DEFAULT 0,
      received_cents INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      after_close INTEGER NOT NULL DEFAULT 0,
      void_reason TEXT,
      voided_at TEXT,
      voided_by INTEGER REFERENCES users(id),
      opened_by INTEGER REFERENCES users(id)
    );
    INSERT INTO orders_relaxed
      (id, room_id, status, opened_at, closed_at, paid_on, list_cents, received_cents, note, after_close, void_reason, voided_at, voided_by, opened_by)
      SELECT id, room_id, status, opened_at, closed_at, paid_on, list_cents, received_cents, note, after_close, void_reason, voided_at, voided_by, opened_by
      FROM orders;
    DROP TABLE orders;
    ALTER TABLE orders_relaxed RENAME TO orders;
  `)
  db.exec("PRAGMA foreign_keys = ON")
}

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex")
  const hash = scryptSync(pin, salt, 32).toString("hex")
  return `${salt}:${hash}`
}

export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":")
  if (!salt || !hash) return false
  const actual = scryptSync(pin, salt, 32)
  const expected = Buffer.from(hash, "hex")
  if (actual.length !== expected.length) return false
  return timingSafeEqual(actual, expected)
}

export function resetAndSeed(db: DatabaseSync) {
  db.exec("PRAGMA foreign_keys = OFF")
  db.exec(`
    DELETE FROM audit;
    DELETE FROM day_closes;
    DELETE FROM expenses;
    DELETE FROM payments;
    DELETE FROM order_lines;
    DELETE FROM appointments;
    DELETE FROM orders;
    DELETE FROM services;
    DELETE FROM rooms;
    DELETE FROM sessions;
    DELETE FROM users;
    DELETE FROM settings;
  `)
  db.exec("PRAGMA foreign_keys = ON")
  seed(db)
}

export function seed(db: DatabaseSync) {
  const insertUser = db.prepare(
    `INSERT INTO users (username, name, role, pin_hash) VALUES (?, ?, ?, ?)`,
  )
  const people: Array<[string, string, Role, string]> = [
    ["lin", "林姐", "boss", "0000"],
    ["chen", "小陈", "front", "1111"],
    ["qiang", "阿强", "tech", "2222"],
    ["mei", "阿美", "tech", "3333"],
    ["zhou", "小周", "tech", "4444"],
    ["hai", "大海", "tech", "5555"],
  ]
  for (const [username, name, role, pin] of people) {
    insertUser.run(username, name, role, hashPin(pin))
  }

  db.prepare(`INSERT INTO settings (key, value) VALUES ('shop_name', '林间按摩')`).run()

  const insertRoom = db.prepare(
    `INSERT INTO rooms (name, kind, sort) VALUES (?, ?, ?)`,
  )
  ;[
    ["101", "普通", 1],
    ["102", "普通", 2],
    ["103", "普通", 3],
    ["104", "普通", 4],
    ["105", "普通", 5],
    ["106", "普通", 6],
    ["201", "VIP", 7],
    ["202", "VIP", 8],
  ].forEach(([name, kind, sort]) => insertRoom.run(name, kind, sort))

  const insertService = db.prepare(
    `INSERT INTO services
      (name, duration_min, price_cents, commission_type, commission_queue, commission_point, commission_extra)
     VALUES (?, ?, ?, 'fixed', ?, ?, ?)`,
  )
  const catalog: Array<[string, number, number, number, number, number]> = [
    ["足疗", 60, 12800, 3000, 4000, 2500],
    ["中式推拿", 60, 16800, 4000, 5500, 3000],
    ["肩颈", 45, 9800, 2500, 3500, 2000],
    ["采耳", 30, 6800, 2000, 2800, 1500],
    ["精油SPA", 90, 29800, 7000, 9000, 5000],
  ]
  for (const row of catalog) insertService.run(...row)

  const today = shanghaiDate()
  const yesterday = addCalendarDays(today, -1)
  const userId = (username: string) =>
    Number(
      (db.prepare(`SELECT id FROM users WHERE username = ?`).get(username) as { id: number }).id,
    )
  const roomId = (name: string) =>
    Number((db.prepare(`SELECT id FROM rooms WHERE name = ?`).get(name) as { id: number }).id)
  const service = (name: string) =>
    db.prepare(`SELECT * FROM services WHERE name = ?`).get(name) as {
      id: number
      name: string
      duration_min: number
      price_cents: number
      commission_type: "fixed"
      commission_queue: number
      commission_point: number
      commission_extra: number
    }

  const frontId = userId("chen")

  function paidOrder(input: {
    room: string
    closedAt: string
    paidOn: string
    method: string
    receivedCents?: number
    lines: Array<{ tech: string; service: string; clock: "queue" | "point" | "extra" }>
    note?: string
  }) {
    const lines = input.lines.map((line) => {
      const item = service(line.service)
      const rate =
        line.clock === "queue"
          ? item.commission_queue
          : line.clock === "point"
            ? item.commission_point
            : item.commission_extra
      return {
        ...line,
        item,
        commission: commissionCents(item.price_cents, item.commission_type, rate),
      }
    })
    const list = lines.reduce((sum, line) => sum + line.item.price_cents, 0)
    const received = input.receivedCents ?? list
    const order = db
      .prepare(
        `INSERT INTO orders
          (room_id, status, opened_at, closed_at, paid_on, list_cents, received_cents, note, opened_by)
         VALUES (?, 'paid', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        roomId(input.room),
        input.closedAt,
        input.closedAt,
        input.paidOn,
        list,
        received,
        input.note ?? "",
        frontId,
      )
    const orderId = Number(order.lastInsertRowid)
    const insertLine = db.prepare(
      `INSERT INTO order_lines
        (order_id, service_id, technician_id, clock_type, name, duration_min, price_cents, commission_cents, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const line of lines) {
      insertLine.run(
        orderId,
        line.item.id,
        userId(line.tech),
        line.clock,
        line.item.name,
        line.item.duration_min,
        line.item.price_cents,
        line.commission,
        input.closedAt,
      )
    }
    db.prepare(`INSERT INTO payments (order_id, method, amount_cents) VALUES (?, ?, ?)`).run(
      orderId,
      input.method,
      received,
    )
  }

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString()
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

  paidOrder({
    room: "101",
    closedAt: hoursAgo(26),
    paidOn: yesterday,
    method: "wechat",
    lines: [{ tech: "hai", service: "足疗", clock: "queue" }],
  })
  paidOrder({
    room: "104",
    closedAt: hoursAgo(5),
    paidOn: today,
    method: "cash",
    lines: [{ tech: "qiang", service: "足疗", clock: "queue" }],
  })
  paidOrder({
    room: "101",
    closedAt: hoursAgo(3),
    paidOn: today,
    method: "wechat",
    lines: [{ tech: "hai", service: "中式推拿", clock: "queue" }],
  })
  paidOrder({
    room: "201",
    closedAt: hoursAgo(2),
    paidOn: today,
    method: "alipay",
    lines: [{ tech: "zhou", service: "肩颈", clock: "point" }],
  })
  paidOrder({
    room: "202",
    closedAt: hoursAgo(1),
    paidOn: today,
    method: "meituan",
    receivedCents: 20000,
    note: "美团到手",
    lines: [
      { tech: "mei", service: "中式推拿", clock: "point" },
      { tech: "mei", service: "足疗", clock: "extra" },
    ],
  })

  db.prepare(
    `INSERT INTO expenses
      (category, amount_cents, method, note, occurred_on, created_at, created_by)
     VALUES ('supplies', 8600, 'wechat', '精油和毛巾', ?, ?, ?)`,
  ).run(today, new Date().toISOString(), frontId)

  function openOrder(input: {
    room: string
    tech: string
    service: string
    clock: "queue" | "point" | "extra"
    startedAt: string
  }) {
    const item = service(input.service)
    const rate =
      input.clock === "queue"
        ? item.commission_queue
        : input.clock === "point"
          ? item.commission_point
          : item.commission_extra
    const commission = commissionCents(item.price_cents, item.commission_type, rate)
    const order = db
      .prepare(
        `INSERT INTO orders (room_id, status, opened_at, list_cents, opened_by)
         VALUES (?, 'open', ?, ?, ?)`,
      )
      .run(roomId(input.room), input.startedAt, item.price_cents, frontId)
    db.prepare(
      `INSERT INTO order_lines
        (order_id, service_id, technician_id, clock_type, name, duration_min, price_cents, commission_cents, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      Number(order.lastInsertRowid),
      item.id,
      userId(input.tech),
      input.clock,
      item.name,
      item.duration_min,
      item.price_cents,
      commission,
      input.startedAt,
    )
  }

  openOrder({ room: "102", tech: "qiang", service: "中式推拿", clock: "point", startedAt: minutesAgo(42) })
  openOrder({ room: "103", tech: "zhou", service: "足疗", clock: "queue", startedAt: minutesAgo(18) })
  openOrder({ room: "105", tech: "mei", service: "采耳", clock: "point", startedAt: minutesAgo(10) })

  const spa = service("精油SPA")
  db.prepare(
    `INSERT INTO appointments
      (technician_id, service_id, guest_name, clock_type, start_at, duration_min, day, status, created_at)
     VALUES (?, ?, '李女士', 'point', ?, ?, ?, 'booked', ?)`,
  ).run(
    userId("hai"),
    spa.id,
    new Date(Date.now() + 90 * 60_000).toISOString(),
    spa.duration_min,
    today,
    new Date().toISOString(),
  )
}

export function setting(db: DatabaseSync, key: string): string {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined
  return row?.value ?? ""
}
