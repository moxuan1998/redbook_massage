import { randomBytes } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import { Hono } from "hono"
import { cors } from "hono/cors"

import { shanghaiDate, shanghaiLocalToIso } from "./dates.js"
import { resetAndSeed, setting, verifyPin, hashPin, type Role, type User } from "./db.js"
import { HttpError } from "./errors.js"
import {
  CLOCK_TYPES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  clockRate,
  commissionCents,
  isClockType,
  isExpenseCategory,
  isPaymentMethod,
  yuanToCents,
  type ClockType,
} from "./money.js"
import { buildReport } from "./report.js"

type Vars = { user: User }

type ServiceRow = {
  id: number
  name: string
  duration_min: number
  price_cents: number
  commission_type: "fixed" | "percent"
  commission_queue: number
  commission_point: number
  commission_extra: number
  active: number
}

type OrderRow = {
  id: number
  room_id: number | null
  status: "open" | "paid" | "void"
  opened_at: string
  closed_at: string | null
  paid_on: string | null
  list_cents: number
  received_cents: number
  note: string
  after_close: number
  void_reason: string | null
  voided_at: string | null
  opened_by: number | null
  room_name?: string
  room_kind?: string
}

type LineRow = {
  id: number
  order_id: number
  service_id: number | null
  technician_id: number
  clock_type: ClockType
  name: string
  duration_min: number
  price_cents: number
  commission_cents: number
  started_at: string
  technician_name: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export function createApp(db: DatabaseSync) {
  const app = new Hono<{ Variables: Vars }>()
  app.use("/api/*", cors())

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400)
    console.error(err)
    return c.json({ error: "服务器出错" }, 500)
  })

  app.notFound((c) => c.json({ error: "没有这个接口" }, 404))

  function userFrom(header: string | undefined): User | null {
    if (!header?.startsWith("Bearer ")) return null
    const token = header.slice(7)
    const row = db
      .prepare(
        `SELECT u.id, u.username, u.name, u.role, u.active
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`,
      )
      .get(token, new Date().toISOString()) as User | undefined
    return row ?? null
  }

  function requireUser(c: { req: { header: (name: string) => string | undefined }; set: (key: "user", user: User) => void }): User {
    const user = userFrom(c.req.header("authorization"))
    if (!user) throw new HttpError(401, "请先登录")
    c.set("user", user)
    return user
  }

  function requireFloor(user: User) {
    if (user.role === "tech") throw new HttpError(403, "技师只看自己的提成")
  }

  function requireBoss(user: User) {
    if (user.role !== "boss") throw new HttpError(403, "只有老板可以改")
  }

  function audit(
    actorId: number | null,
    action: string,
    entity: string,
    entityId: number | string,
    reason = "",
    data: unknown = {},
  ) {
    db.prepare(
      `INSERT INTO audit (at, actor_id, action, entity, entity_id, reason, data_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(new Date().toISOString(), actorId, action, entity, String(entityId), reason, JSON.stringify(data))
  }

  function withTx<T>(fn: () => T): T {
    db.exec("BEGIN IMMEDIATE")
    try {
      const result = fn()
      db.exec("COMMIT")
      return result
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }

  function dayClosed(day: string): boolean {
    return Boolean(db.prepare(`SELECT 1 AS ok FROM day_closes WHERE day = ?`).get(day))
  }

  function assertCanAmend(user: User, day: string) {
    if (dayClosed(day) && user.role !== "boss") {
      throw new HttpError(403, "这一天已日结，只有老板可以改")
    }
  }

  function publicUser(user: User) {
    return { id: user.id, username: user.username, name: user.name, role: user.role as Role }
  }

  function serviceJson(row: ServiceRow) {
    return {
      id: row.id,
      name: row.name,
      durationMin: row.duration_min,
      priceCents: row.price_cents,
      commissionType: row.commission_type,
      commissionQueue: row.commission_queue,
      commissionPoint: row.commission_point,
      commissionExtra: row.commission_extra,
      active: Boolean(row.active),
    }
  }

  function getService(id: number): ServiceRow {
    const row = db.prepare(`SELECT * FROM services WHERE id = ?`).get(id) as ServiceRow | undefined
    if (!row || !row.active) throw new HttpError(400, "项目不存在")
    return row
  }

  function getTech(id: number): User {
    const row = db
      .prepare(`SELECT id, username, name, role, active FROM users WHERE id = ?`)
      .get(id) as User | undefined
    if (!row || row.role !== "tech" || !row.active) throw new HttpError(400, "技师不存在")
    return row
  }

  function lineFrom(service: ServiceRow, tech: User, clockType: ClockType, startedAt: string): Omit<LineRow, "id" | "order_id" | "technician_name"> & { technician_name: string } {
    const rate = clockRate(service, clockType)
    return {
      service_id: service.id,
      technician_id: tech.id,
      clock_type: clockType,
      name: service.name,
      duration_min: service.duration_min,
      price_cents: service.price_cents,
      commission_cents: commissionCents(service.price_cents, service.commission_type, rate),
      started_at: startedAt,
      technician_name: tech.name,
    }
  }

  function assertTechFree(techId: number) {
    const busy = db
      .prepare(
        `SELECT 1 AS ok FROM order_lines l
         JOIN orders o ON o.id = l.order_id
         WHERE l.technician_id = ? AND o.status = 'open'`,
      )
      .get(techId)
    if (busy) throw new HttpError(409, "这个技师还在上钟")
  }

  function assertNoOverlap(techId: number, startIso: string, durationMin: number) {
    const start = new Date(startIso).getTime()
    const end = start + durationMin * 60_000
    const rows = db
      .prepare(
        `SELECT start_at, duration_min FROM appointments
         WHERE technician_id = ? AND status IN ('booked', 'in_service')`,
      )
      .all(techId) as Array<{ start_at: string; duration_min: number }>
    for (const row of rows) {
      const otherStart = new Date(row.start_at).getTime()
      const otherEnd = otherStart + row.duration_min * 60_000
      if (otherStart < end && otherEnd > start) throw new HttpError(409, "这个时段技师已经有预约")
    }
  }

  function readClockBody(body: Record<string, unknown>) {
    const service = getService(Number(body.serviceId))
    const tech = getTech(Number(body.technicianId))
    if (!isClockType(body.clockType)) throw new HttpError(400, "请选择排钟、点钟或加钟")
    return { service, tech, clockType: body.clockType }
  }

  function recalc(orderId: number) {
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(price_cents), 0) AS list_cents FROM order_lines WHERE order_id = ?`,
      )
      .get(orderId) as { list_cents: number }
    db.prepare(`UPDATE orders SET list_cents = ? WHERE id = ?`).run(row.list_cents, orderId)
  }

  function orderLines(orderId: number): LineRow[] {
    return db
      .prepare(
        `SELECT l.*, u.name AS technician_name
         FROM order_lines l JOIN users u ON u.id = l.technician_id
         WHERE l.order_id = ?
         ORDER BY l.id`,
      )
      .all(orderId) as LineRow[]
  }

  function paymentsOf(orderId: number) {
    return (
      db.prepare(`SELECT method, amount_cents FROM payments WHERE order_id = ? ORDER BY id`).all(orderId) as Array<{
        method: string
        amount_cents: number
      }>
    ).map((row) => ({ method: row.method, amountCents: row.amount_cents }))
  }

  function presentOrder(row: OrderRow) {
    const lines = orderLines(row.id)
    return {
      id: row.id,
      roomId: row.room_id,
      roomName: row.room_id ? (row.room_name ?? "") : "预约",
      roomKind: row.room_kind ?? "",
      status: row.status,
      openedAt: row.opened_at,
      closedAt: row.closed_at,
      paidOn: row.paid_on,
      listCents: row.list_cents,
      receivedCents: row.received_cents,
      note: row.note,
      afterClose: Boolean(row.after_close),
      voidReason: row.void_reason,
      voidedAt: row.voided_at,
      lines: lines.map((line) => ({
        id: line.id,
        serviceId: line.service_id,
        technicianId: line.technician_id,
        technicianName: line.technician_name,
        clockType: line.clock_type,
        name: line.name,
        durationMin: line.duration_min,
        priceCents: line.price_cents,
        commissionCents: line.commission_cents,
        startedAt: line.started_at,
      })),
      payments: paymentsOf(row.id),
    }
  }

  function loadOrder(id: number): OrderRow {
    const row = db
      .prepare(
        `SELECT o.*, r.name AS room_name, r.kind AS room_kind
         FROM orders o LEFT JOIN rooms r ON r.id = o.room_id
         WHERE o.id = ?`,
      )
      .get(id) as OrderRow | undefined
    if (!row) throw new HttpError(404, "没有这张单")
    return row
  }

  function presentReport(from: string, to: string) {
    const report = buildReport(db, from, to)
    const close = db.prepare(`SELECT snapshot_json, closed_at FROM day_closes WHERE day = ?`).get(from) as
      | { snapshot_json: string; closed_at: string }
      | undefined
    let changedAfterClose = false
    if (from === to && close) {
      const snapshot = JSON.parse(close.snapshot_json) as { receivedCents?: number; expenseCents?: number }
      changedAfterClose =
        snapshot.receivedCents !== report.receivedCents || snapshot.expenseCents !== report.expenseCents
    }
    return { ...report, closed: Boolean(close), closedAt: close?.closed_at ?? null, changedAfterClose }
  }

  app.get("/api/health", (c) => c.json({ ok: true }))

  app.get("/api/meta", (c) =>
    c.json({
      shopName: setting(db, "shop_name") || "按摩店",
      clockTypes: CLOCK_TYPES,
      paymentMethods: PAYMENT_METHODS,
      expenseCategories: EXPENSE_CATEGORIES,
    }),
  )

  app.get("/api/auth/staff", (c) => {
    const rows = db
      .prepare(
        `SELECT id, username, name, role FROM users WHERE active = 1
         ORDER BY CASE role WHEN 'boss' THEN 0 WHEN 'front' THEN 1 ELSE 2 END, id`,
      )
      .all() as Array<{ id: number; username: string; name: string; role: Role }>
    return c.json({ staff: rows })
  })

  app.post("/api/auth/login", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { username?: string; pin?: string }
    const username = String(body.username ?? "").trim()
    const pin = String(body.pin ?? "").trim()
    const row = db
      .prepare(`SELECT id, username, name, role, active, pin_hash FROM users WHERE username = ?`)
      .get(username) as (User & { pin_hash: string }) | undefined
    if (!row || !row.active || !verifyPin(pin, row.pin_hash)) {
      throw new HttpError(401, "口令不对")
    }
    const token = randomBytes(24).toString("hex")
    const expires = new Date(Date.now() + 30 * 24 * 3600_000).toISOString()
    db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).run(token, row.id, expires)
    return c.json({ token, user: publicUser(row), shopName: setting(db, "shop_name") })
  })

  app.get("/api/me", (c) => {
    const user = requireUser(c)
    return c.json({ user: publicUser(user), shopName: setting(db, "shop_name") })
  })

  app.get("/api/me/statement", (c) => {
    const user = requireUser(c)
    if (user.role !== "tech") throw new HttpError(400, "这是技师的提成")
    const from = c.req.query("from") || shanghaiDate()
    const to = c.req.query("to") || from
    if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, "日期不对")
    const lines = db
      .prepare(
        `SELECT l.clock_type, l.name, l.price_cents, l.commission_cents, l.started_at,
                o.paid_on, COALESCE(r.name, '预约') AS room_name
         FROM order_lines l
         JOIN orders o ON o.id = l.order_id
         LEFT JOIN rooms r ON r.id = o.room_id
         WHERE l.technician_id = ? AND o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?
         ORDER BY o.paid_on DESC, l.id DESC`,
      )
      .all(user.id, from, to) as Array<{
      clock_type: ClockType
      name: string
      price_cents: number
      commission_cents: number
      started_at: string
      paid_on: string
      room_name: string
    }>
    const commissionCentsSum = lines.reduce((sum, line) => sum + line.commission_cents, 0)
    const openLines = db
      .prepare(
        `SELECT l.clock_type, l.name, l.price_cents, l.commission_cents, l.started_at, COALESCE(r.name, '预约') AS room_name
         FROM order_lines l
         JOIN orders o ON o.id = l.order_id
         LEFT JOIN rooms r ON r.id = o.room_id
         WHERE l.technician_id = ? AND o.status = 'open'
         ORDER BY l.id`,
      )
      .all(user.id) as Array<{
      clock_type: ClockType
      name: string
      price_cents: number
      commission_cents: number
      started_at: string
      room_name: string
    }>
    const presentLine = (line: {
      clock_type: ClockType
      name: string
      price_cents: number
      commission_cents: number
      started_at: string
      room_name: string
      paid_on?: string
    }) => ({
      clockType: line.clock_type,
      name: line.name,
      priceCents: line.price_cents,
      commissionCents: line.commission_cents,
      startedAt: line.started_at,
      paidOn: line.paid_on ?? null,
      roomName: line.room_name,
    })
    return c.json({
      from,
      to,
      clocks: lines.length,
      commissionCents: commissionCentsSum,
      lines: lines.map(presentLine),
      openLines: openLines.map(presentLine),
    })
  })

  app.get("/api/rooms", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const rooms = db
      .prepare(
        `SELECT r.id, r.name, r.kind, r.sort, o.id AS order_id
         FROM rooms r
         LEFT JOIN orders o ON o.room_id = r.id AND o.status = 'open'
         WHERE r.active = 1
         ORDER BY r.sort, r.id`,
      )
      .all() as Array<{ id: number; name: string; kind: string; sort: number; order_id: number | null }>
    return c.json({
      rooms: rooms.map((room) => ({
        id: room.id,
        name: room.name,
        kind: room.kind,
        order: room.order_id ? presentOrder(loadOrder(room.order_id)) : null,
      })),
    })
  })

  app.post("/api/rooms/:id/open", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const roomId = Number(c.req.param("id"))
    const body = (await c.req.json()) as Record<string, unknown>
    const orderId = withTx(() => {
      const room = db.prepare(`SELECT id, active FROM rooms WHERE id = ?`).get(roomId) as
        | { id: number; active: number }
        | undefined
      if (!room || !room.active) throw new HttpError(404, "没有这个房间")
      const open = db
        .prepare(`SELECT id FROM orders WHERE room_id = ? AND status = 'open'`)
        .get(roomId) as { id: number } | undefined
      if (open) throw new HttpError(409, "这个房间已经在上钟")
      const { service, tech, clockType } = readClockBody(body)
      const now = new Date().toISOString()
      const line = lineFrom(service, tech, clockType, now)
      const created = db
        .prepare(
          `INSERT INTO orders (room_id, status, opened_at, list_cents, opened_by)
           VALUES (?, 'open', ?, ?, ?)`,
        )
        .run(roomId, now, line.price_cents, user.id)
      const id = Number(created.lastInsertRowid)
      db.prepare(
        `INSERT INTO order_lines
          (order_id, service_id, technician_id, clock_type, name, duration_min, price_cents, commission_cents, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        line.service_id,
        line.technician_id,
        line.clock_type,
        line.name,
        line.duration_min,
        line.price_cents,
        line.commission_cents,
        line.started_at,
      )
      audit(user.id, "open", "order", id, "", {
        roomId,
        service: service.name,
        tech: tech.name,
        clockType,
      })
      return id
    })
    return c.json({ order: presentOrder(loadOrder(orderId)) })
  })

  app.post("/api/orders/:id/lines", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const orderId = Number(c.req.param("id"))
    const body = (await c.req.json()) as Record<string, unknown>
    withTx(() => {
      const order = loadOrder(orderId)
      if (order.status !== "open") throw new HttpError(400, "这张单已经结束")
      const { service, tech, clockType } = readClockBody(body)
      const now = new Date().toISOString()
      const line = lineFrom(service, tech, clockType, now)
      db.prepare(
        `INSERT INTO order_lines
          (order_id, service_id, technician_id, clock_type, name, duration_min, price_cents, commission_cents, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        orderId,
        line.service_id,
        line.technician_id,
        line.clock_type,
        line.name,
        line.duration_min,
        line.price_cents,
        line.commission_cents,
        line.started_at,
      )
      recalc(orderId)
      audit(user.id, "add_line", "order", orderId, "", { service: service.name, clockType, tech: tech.name })
    })
    return c.json({ order: presentOrder(loadOrder(orderId)) })
  })

  app.post("/api/orders/:id/checkout", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const orderId = Number(c.req.param("id"))
    const body = (await c.req.json()) as {
      received?: unknown
      payments?: Array<{ method?: string; amount?: unknown }>
      note?: string
    }
    const today = shanghaiDate()
    withTx(() => {
      const order = loadOrder(orderId)
      if (order.status !== "open") throw new HttpError(400, "这张单已经结束")
      const lines = orderLines(orderId)
      if (lines.length === 0) throw new HttpError(400, "还没有项目")
      const received = yuanToCents(body.received)
      const payments = Array.isArray(body.payments) ? body.payments : []
      const normalized = payments
        .map((payment) => {
          if (!isPaymentMethod(payment.method)) throw new HttpError(400, "支付方式不对")
          return { method: payment.method, amountCents: yuanToCents(payment.amount) }
        })
        .filter((payment) => payment.amountCents > 0)
      const paid = normalized.reduce((sum, payment) => sum + payment.amountCents, 0)
      if (paid !== received) throw new HttpError(400, "支付方式加起来要等于实收")
      if (received === 0 && normalized.length > 0) throw new HttpError(400, "实收是 0 就不用拆支付")
      const list = lines.reduce((sum, line) => sum + line.price_cents, 0)
      const afterClose = dayClosed(today) ? 1 : 0
      const now = new Date().toISOString()
      db.prepare(`DELETE FROM payments WHERE order_id = ?`).run(orderId)
      const insertPayment = db.prepare(
        `INSERT INTO payments (order_id, method, amount_cents) VALUES (?, ?, ?)`,
      )
      for (const payment of normalized) insertPayment.run(orderId, payment.method, payment.amountCents)
      db.prepare(
        `UPDATE orders
         SET status = 'paid', closed_at = ?, paid_on = ?, list_cents = ?, received_cents = ?,
             note = ?, after_close = ?
         WHERE id = ?`,
      ).run(
        now,
        today,
        list,
        received,
        String(body.note ?? "").trim().slice(0, 80) || order.note,
        afterClose,
        orderId,
      )
      db.prepare(`UPDATE appointments SET status = 'done' WHERE order_id = ? AND status = 'in_service'`).run(orderId)
      audit(user.id, "checkout", "order", orderId, "", { received, afterClose: Boolean(afterClose) })
    })
    return c.json({ order: presentOrder(loadOrder(orderId)) })
  })

  app.post("/api/orders/:id/void", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const orderId = Number(c.req.param("id"))
    const body = (await c.req.json()) as { reason?: string }
    const reason = String(body.reason ?? "").trim()
    if (reason.length < 2) throw new HttpError(400, "作废要写原因")
    withTx(() => {
      const order = loadOrder(orderId)
      if (order.status === "void") throw new HttpError(400, "这张单已经作废")
      if (order.status === "paid" && order.paid_on) assertCanAmend(user, order.paid_on)
      const now = new Date().toISOString()
      db.prepare(
        `UPDATE orders SET status = 'void', void_reason = ?, voided_at = ?, voided_by = ? WHERE id = ?`,
      ).run(reason, now, user.id, orderId)
      db.prepare(
        `UPDATE appointments SET status = 'cancelled' WHERE order_id = ? AND status = 'in_service'`,
      ).run(orderId)
      audit(user.id, "void", "order", orderId, reason)
    })
    return c.json({ order: presentOrder(loadOrder(orderId)) })
  })

  app.get("/api/orders/:id", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    return c.json({ order: presentOrder(loadOrder(Number(c.req.param("id")))) })
  })

  app.get("/api/orders", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const from = c.req.query("from") || shanghaiDate()
    const to = c.req.query("to") || from
    const status = c.req.query("status") || ""
    if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, "日期不对")
    const params: Array<string> = [from, to, from, to]
    let statusSql = ""
    if (status === "open" || status === "paid" || status === "void") {
      statusSql = "AND o.status = ?"
      params.push(status)
    }
    const rows = db
      .prepare(
        `SELECT o.*, r.name AS room_name, r.kind AS room_kind
         FROM orders o LEFT JOIN rooms r ON r.id = o.room_id
         WHERE (
           o.status = 'open'
           OR (o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?)
           OR (o.status = 'void' AND ((o.paid_on >= ? AND o.paid_on <= ?) OR o.paid_on IS NULL))
         ) ${statusSql}
         ORDER BY o.id DESC
         LIMIT 200`,
      )
      .all(...params) as OrderRow[]
    return c.json({ orders: rows.map(presentOrder) })
  })

  type AppointmentRow = {
    id: number
    technician_id: number
    technician_name: string
    service_id: number
    service_name: string
    price_cents: number
    guest_name: string
    clock_type: ClockType
    start_at: string
    duration_min: number
    day: string
    status: string
    order_id: number | null
    room_id: number | null
    room_name: string | null
  }

  const appointmentSql = `
    SELECT a.*, u.name AS technician_name, s.name AS service_name, s.price_cents, r.name AS room_name
    FROM appointments a
    JOIN users u ON u.id = a.technician_id
    JOIN services s ON s.id = a.service_id
    LEFT JOIN rooms r ON r.id = a.room_id
  `

  function presentAppointment(row: AppointmentRow) {
    return {
      id: row.id,
      technicianId: row.technician_id,
      technicianName: row.technician_name,
      serviceId: row.service_id,
      serviceName: row.service_name,
      priceCents: row.price_cents,
      guestName: row.guest_name,
      clockType: row.clock_type,
      startAt: row.start_at,
      durationMin: row.duration_min,
      day: row.day,
      status: row.status,
      orderId: row.order_id,
      roomId: row.room_id,
      roomName: row.room_name ?? "",
    }
  }

  function loadAppointment(id: number): AppointmentRow {
    const row = db.prepare(`${appointmentSql} WHERE a.id = ?`).get(id) as AppointmentRow | undefined
    if (!row) throw new HttpError(404, "没有这个预约")
    return row
  }

  app.get("/api/appointments", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const from = c.req.query("from") || shanghaiDate()
    const to = c.req.query("to") || from
    if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, "日期不对")
    const rows = db
      .prepare(`${appointmentSql} WHERE a.day >= ? AND a.day <= ? ORDER BY a.start_at, a.id`)
      .all(from, to) as AppointmentRow[]
    return c.json({ appointments: rows.map(presentAppointment) })
  })

  app.post("/api/appointments", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const day = String(body.day ?? "")
    const time = String(body.time ?? "")
    if (!DAY.test(day) || !CLOCK_TIME.test(time)) throw new HttpError(400, "时间不对")
    const service = getService(Number(body.serviceId))
    const tech = getTech(Number(body.technicianId))
    const clockType = body.clockType === undefined || body.clockType === "" ? "point" : body.clockType
    if (!isClockType(clockType)) throw new HttpError(400, "请选择排钟、点钟或加钟")
    const guestName = String(body.guestName ?? "").trim().slice(0, 20)
    const startAt = shanghaiLocalToIso(day, time)
    const id = withTx(() => {
      assertNoOverlap(tech.id, startAt, service.duration_min)
      const result = db
        .prepare(
          `INSERT INTO appointments
            (technician_id, service_id, guest_name, clock_type, start_at, duration_min, day, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?)`,
        )
        .run(tech.id, service.id, guestName, clockType, startAt, service.duration_min, day, new Date().toISOString())
      const appointmentId = Number(result.lastInsertRowid)
      audit(user.id, "book", "appointment", appointmentId, "", { tech: tech.name, service: service.name, day, time })
      return appointmentId
    })
    return c.json({ appointment: presentAppointment(loadAppointment(id)) })
  })

  app.post("/api/appointments/:id/cancel", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const id = Number(c.req.param("id"))
    withTx(() => {
      const appointment = loadAppointment(id)
      if (appointment.status !== "booked") throw new HttpError(400, "已经开始的预约，到账单里作废")
      db.prepare(`UPDATE appointments SET status = 'cancelled' WHERE id = ?`).run(id)
      audit(user.id, "cancel", "appointment", id, "")
    })
    return c.json({ appointment: presentAppointment(loadAppointment(id)) })
  })

  app.post("/api/appointments/:id/start", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const id = Number(c.req.param("id"))
    const body = (await c.req.json().catch(() => ({}))) as { roomId?: unknown }
    const roomId = body.roomId == null || body.roomId === "" ? null : Number(body.roomId)
    withTx(() => {
      const appointment = loadAppointment(id)
      if (appointment.status !== "booked") throw new HttpError(400, "这个预约不能再开始")
      assertTechFree(appointment.technician_id)
      if (roomId != null) {
        if (!Number.isInteger(roomId)) throw new HttpError(400, "房间不对")
        const room = db.prepare(`SELECT id, active FROM rooms WHERE id = ?`).get(roomId) as
          | { id: number; active: number }
          | undefined
        if (!room || !room.active) throw new HttpError(400, "房间不存在")
        const taken = db.prepare(`SELECT 1 AS ok FROM orders WHERE room_id = ? AND status = 'open'`).get(roomId)
        if (taken) throw new HttpError(409, "这个房间有人")
      }
      const service = getService(appointment.service_id)
      const tech = getTech(appointment.technician_id)
      const now = new Date().toISOString()
      const line = lineFrom(service, tech, appointment.clock_type, now)
      const note = appointment.guest_name ? `预约 ${appointment.guest_name}` : "预约"
      const order = db
        .prepare(
          `INSERT INTO orders (room_id, status, opened_at, list_cents, note, opened_by)
           VALUES (?, 'open', ?, ?, ?, ?)`,
        )
        .run(roomId, now, line.price_cents, note, user.id)
      const orderId = Number(order.lastInsertRowid)
      db.prepare(
        `INSERT INTO order_lines
          (order_id, service_id, technician_id, clock_type, name, duration_min, price_cents, commission_cents, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        orderId,
        line.service_id,
        line.technician_id,
        line.clock_type,
        line.name,
        line.duration_min,
        line.price_cents,
        line.commission_cents,
        line.started_at,
      )
      db.prepare(`UPDATE appointments SET status = 'in_service', order_id = ?, room_id = ? WHERE id = ?`).run(
        orderId,
        roomId,
        id,
      )
      audit(user.id, "start", "appointment", id, "", { orderId, roomId })
    })
    const appointment = loadAppointment(id)
    return c.json({
      appointment: presentAppointment(appointment),
      order: presentOrder(loadOrder(appointment.order_id as number)),
    })
  })

  app.get("/api/today", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const today = shanghaiDate()
    return c.json(presentReport(today, today))
  })

  app.get("/api/reports", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const from = c.req.query("from") || shanghaiDate()
    const to = c.req.query("to") || from
    if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, "日期不对")
    return c.json(presentReport(from, to))
  })

  app.get("/api/expenses", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const from = c.req.query("from") || shanghaiDate()
    const to = c.req.query("to") || from
    if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, "日期不对")
    const rows = db
      .prepare(
        `SELECT e.*, u.name AS created_name
         FROM expenses e LEFT JOIN users u ON u.id = e.created_by
         WHERE e.occurred_on >= ? AND e.occurred_on <= ?
         ORDER BY e.id DESC`,
      )
      .all(from, to) as Array<{
      id: number
      category: string
      amount_cents: number
      method: string
      note: string
      occurred_on: string
      created_at: string
      created_name: string | null
      voided_at: string | null
      void_reason: string | null
    }>
    return c.json({
      expenses: rows.map((row) => ({
        id: row.id,
        category: row.category,
        amountCents: row.amount_cents,
        method: row.method,
        note: row.note,
        occurredOn: row.occurred_on,
        createdAt: row.created_at,
        createdName: row.created_name,
        voidedAt: row.voided_at,
        voidReason: row.void_reason,
      })),
    })
  })

  app.post("/api/expenses", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const body = (await c.req.json()) as {
      category?: string
      amount?: unknown
      method?: string
      note?: string
      occurredOn?: string
    }
    if (!isExpenseCategory(body.category)) throw new HttpError(400, "开支类别不对")
    if (!isPaymentMethod(body.method)) throw new HttpError(400, "支付方式不对")
    const amount = yuanToCents(body.amount)
    if (amount <= 0) throw new HttpError(400, "开支金额要大于 0")
    const occurredOn = body.occurredOn || shanghaiDate()
    if (!DAY.test(occurredOn)) throw new HttpError(400, "日期不对")
    assertCanAmend(user, occurredOn)
    const now = new Date().toISOString()
    const created = db
      .prepare(
        `INSERT INTO expenses (category, amount_cents, method, note, occurred_on, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(body.category, amount, body.method, String(body.note ?? "").slice(0, 80), occurredOn, now, user.id)
    audit(user.id, "expense", "expense", Number(created.lastInsertRowid))
    return c.json({ id: Number(created.lastInsertRowid) })
  })

  app.post("/api/expenses/:id/void", async (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const body = (await c.req.json()) as { reason?: string }
    const reason = String(body.reason ?? "").trim()
    if (reason.length < 2) throw new HttpError(400, "作废要写原因")
    const id = Number(c.req.param("id"))
    const row = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(id) as
      | { id: number; occurred_on: string; voided_at: string | null }
      | undefined
    if (!row) throw new HttpError(404, "没有这笔开支")
    if (row.voided_at) throw new HttpError(400, "这笔开支已经作废")
    assertCanAmend(user, row.occurred_on)
    db.prepare(`UPDATE expenses SET voided_at = ?, void_reason = ?, voided_by = ? WHERE id = ?`).run(
      new Date().toISOString(),
      reason,
      user.id,
      id,
    )
    audit(user.id, "void", "expense", id, reason)
    return c.json({ ok: true })
  })

  app.get("/api/services", (c) => {
    const user = requireUser(c)
    const includeInactive = c.req.query("all") === "1"
    if (includeInactive) requireBoss(user)
    else requireFloor(user)
    const rows = db
      .prepare(
        `SELECT * FROM services ${includeInactive ? "" : "WHERE active = 1"} ORDER BY active DESC, id`,
      )
      .all() as ServiceRow[]
    return c.json({ services: rows.map(serviceJson) })
  })

  app.post("/api/services", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const body = (await c.req.json()) as Record<string, unknown>
    const fields = readServiceBody(body)
    const created = db
      .prepare(
        `INSERT INTO services
          (name, duration_min, price_cents, commission_type, commission_queue, commission_point, commission_extra)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        fields.name,
        fields.durationMin,
        fields.priceCents,
        fields.commissionType,
        fields.commissionQueue,
        fields.commissionPoint,
        fields.commissionExtra,
      )
    audit(user.id, "create", "service", Number(created.lastInsertRowid))
    const row = db.prepare(`SELECT * FROM services WHERE id = ?`).get(Number(created.lastInsertRowid)) as ServiceRow
    return c.json({ service: serviceJson(row) })
  })

  app.patch("/api/services/:id", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const id = Number(c.req.param("id"))
    const existing = db.prepare(`SELECT * FROM services WHERE id = ?`).get(id) as ServiceRow | undefined
    if (!existing) throw new HttpError(404, "没有这个项目")
    const body = (await c.req.json()) as Record<string, unknown>
    const fields = readServiceBody({ ...serviceToInput(existing), ...body })
    const active = body.active === undefined ? existing.active : body.active ? 1 : 0
    db.prepare(
      `UPDATE services
       SET name = ?, duration_min = ?, price_cents = ?, commission_type = ?,
           commission_queue = ?, commission_point = ?, commission_extra = ?, active = ?
       WHERE id = ?`,
    ).run(
      fields.name,
      fields.durationMin,
      fields.priceCents,
      fields.commissionType,
      fields.commissionQueue,
      fields.commissionPoint,
      fields.commissionExtra,
      active,
      id,
    )
    audit(user.id, "update", "service", id)
    return c.json({ service: serviceJson(db.prepare(`SELECT * FROM services WHERE id = ?`).get(id) as ServiceRow) })
  })

  app.get("/api/rooms/manage", (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const rows = db.prepare(`SELECT * FROM rooms ORDER BY sort, id`).all() as Array<{
      id: number
      name: string
      kind: string
      sort: number
      active: number
    }>
    return c.json({
      rooms: rows.map((row) => ({ ...row, active: Boolean(row.active) })),
    })
  })

  app.post("/api/rooms", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const body = (await c.req.json()) as { name?: string; kind?: string }
    const name = String(body.name ?? "").trim()
    if (!name || name.length > 12) throw new HttpError(400, "房间名不对")
    const kind = body.kind === "VIP" ? "VIP" : "普通"
    const sortRow = db.prepare(`SELECT COALESCE(MAX(sort), 0) AS sort FROM rooms`).get() as { sort: number }
    try {
      const created = db
        .prepare(`INSERT INTO rooms (name, kind, sort) VALUES (?, ?, ?)`)
        .run(name, kind, Number(sortRow.sort) + 1)
      audit(user.id, "create", "room", Number(created.lastInsertRowid))
      return c.json({ id: Number(created.lastInsertRowid) })
    } catch {
      throw new HttpError(400, "已经有这个房间")
    }
  })

  app.patch("/api/rooms/:id", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const id = Number(c.req.param("id"))
    const room = db.prepare(`SELECT * FROM rooms WHERE id = ?`).get(id) as
      | { id: number; name: string; kind: string; active: number }
      | undefined
    if (!room) throw new HttpError(404, "没有这个房间")
    const body = (await c.req.json()) as { name?: string; kind?: string; active?: boolean }
    const name = body.name === undefined ? room.name : String(body.name).trim()
    if (!name || name.length > 12) throw new HttpError(400, "房间名不对")
    const kind = body.kind === undefined ? room.kind : body.kind === "VIP" ? "VIP" : "普通"
    const active = body.active === undefined ? room.active : body.active ? 1 : 0
    if (!active) {
      const open = db.prepare(`SELECT id FROM orders WHERE room_id = ? AND status = 'open'`).get(id)
      if (open) throw new HttpError(400, "这个房间还在上钟，先结账再停用")
    }
    try {
      db.prepare(`UPDATE rooms SET name = ?, kind = ?, active = ? WHERE id = ?`).run(name, kind, active, id)
    } catch {
      throw new HttpError(400, "已经有这个房间")
    }
    audit(user.id, "update", "room", id)
    return c.json({ ok: true })
  })

  app.get("/api/staff", (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const rows = db
      .prepare(`SELECT id, username, name, role, active FROM users ORDER BY id`)
      .all() as Array<User>
    return c.json({ staff: rows.map((row) => ({ ...publicUser(row), active: Boolean(row.active) })) })
  })

  app.post("/api/staff", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const body = (await c.req.json()) as { username?: string; name?: string; role?: string; pin?: string }
    const username = String(body.username ?? "").trim()
    const name = String(body.name ?? "").trim()
    const pin = String(body.pin ?? "").trim()
    if (!/^[a-z0-9]{2,16}$/.test(username)) throw new HttpError(400, "登录名用 2 到 16 位小写字母或数字")
    if (!name || name.length > 12) throw new HttpError(400, "姓名不对")
    if (!/^\d{4}$/.test(pin)) throw new HttpError(400, "口令用 4 位数字")
    if (body.role !== "front" && body.role !== "tech") throw new HttpError(400, "只能加前台或技师")
    try {
      const created = db
        .prepare(`INSERT INTO users (username, name, role, pin_hash) VALUES (?, ?, ?, ?)`)
        .run(username, name, body.role, hashPin(pin))
      audit(user.id, "create", "user", Number(created.lastInsertRowid))
      return c.json({ id: Number(created.lastInsertRowid) })
    } catch {
      throw new HttpError(400, "登录名已经被用了")
    }
  })

  app.patch("/api/staff/:id", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const id = Number(c.req.param("id"))
    const existing = db.prepare(`SELECT id, username, name, role, active FROM users WHERE id = ?`).get(id) as
      | User
      | undefined
    if (!existing) throw new HttpError(404, "没有这个人")
    const body = (await c.req.json()) as { name?: string; active?: boolean; pin?: string }
    const name = body.name === undefined ? existing.name : String(body.name).trim()
    if (!name || name.length > 12) throw new HttpError(400, "姓名不对")
    const active = body.active === undefined ? existing.active : body.active ? 1 : 0
    if (!active && existing.role === "boss") throw new HttpError(400, "老板账号不能停用")
    if (body.pin !== undefined && !/^\d{4}$/.test(body.pin)) throw new HttpError(400, "口令用 4 位数字")
    if (body.pin) {
      db.prepare(`UPDATE users SET name = ?, active = ?, pin_hash = ? WHERE id = ?`).run(
        name,
        active,
        hashPin(body.pin),
        id,
      )
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id)
    } else {
      db.prepare(`UPDATE users SET name = ?, active = ? WHERE id = ?`).run(name, active, id)
    }
    audit(user.id, "update", "user", id)
    return c.json({ ok: true })
  })

  app.patch("/api/settings", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const body = (await c.req.json()) as { shopName?: string }
    const shopName = String(body.shopName ?? "").trim()
    if (!shopName || shopName.length > 20) throw new HttpError(400, "店名不对")
    db.prepare(
      `INSERT INTO settings (key, value) VALUES ('shop_name', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(shopName)
    audit(user.id, "update", "settings", "shop_name")
    return c.json({ shopName })
  })

  app.get("/api/day-closes", (c) => {
    const user = requireUser(c)
    requireFloor(user)
    const rows = db
      .prepare(
        `SELECT d.day, d.closed_at, d.snapshot_json, u.name AS closed_name
         FROM day_closes d LEFT JOIN users u ON u.id = d.closed_by
         ORDER BY d.day DESC LIMIT 60`,
      )
      .all() as Array<{ day: string; closed_at: string; snapshot_json: string; closed_name: string | null }>
    return c.json({
      closes: rows.map((row) => ({
        day: row.day,
        closedAt: row.closed_at,
        closedName: row.closed_name,
        snapshot: JSON.parse(row.snapshot_json),
      })),
    })
  })

  app.post("/api/day-closes", async (c) => {
    const user = requireUser(c)
    requireBoss(user)
    const body = (await c.req.json().catch(() => ({}))) as { day?: string }
    const day = body.day || shanghaiDate()
    if (!DAY.test(day)) throw new HttpError(400, "日期不对")
    if (dayClosed(day)) throw new HttpError(409, "这一天已经日结")
    const snapshot = buildReport(db, day, day)
    db.prepare(
      `INSERT INTO day_closes (day, closed_at, closed_by, snapshot_json) VALUES (?, ?, ?, ?)`,
    ).run(day, new Date().toISOString(), user.id, JSON.stringify(snapshot))
    audit(user.id, "day_close", "day", day)
    return c.json({ ok: true, snapshot })
  })

  app.post("/api/demo/reset", (c) => {
    const user = requireUser(c)
    requireBoss(user)
    resetAndSeed(db)
    return c.json({ ok: true })
  })

  return app
}

function readServiceBody(body: Record<string, unknown>) {
  const name = String(body.name ?? "").trim()
  const durationMin = Number(body.durationMin)
  if (!name || name.length > 20) throw new HttpError(400, "项目名不对")
  if (!Number.isInteger(durationMin) || durationMin < 5 || durationMin > 300) {
    throw new HttpError(400, "时长要在 5 到 300 分钟")
  }
  const priceCents = yuanToCents(body.price)
  const commissionType = body.commissionType === "percent" ? "percent" : "fixed"
  const rates = [body.commissionQueue, body.commissionPoint, body.commissionExtra].map((value) => {
    if (commissionType === "percent") {
      const rate = Number(value)
      if (!Number.isInteger(rate) || rate < 0 || rate > 100) throw new HttpError(400, "提成比例要在 0 到 100")
      return rate
    }
    return yuanToCents(value)
  })
  return {
    name,
    durationMin,
    priceCents,
    commissionType,
    commissionQueue: rates[0],
    commissionPoint: rates[1],
    commissionExtra: rates[2],
  }
}

function serviceToInput(row: ServiceRow) {
  const money = (cents: number) => (row.commission_type === "fixed" ? cents / 100 : cents)
  return {
    name: row.name,
    durationMin: row.duration_min,
    price: row.price_cents / 100,
    commissionType: row.commission_type,
    commissionQueue: money(row.commission_queue),
    commissionPoint: money(row.commission_point),
    commissionExtra: money(row.commission_extra),
  }
}
