import type { DatabaseSync } from "node:sqlite"
import { Hono } from "hono"
import { cors } from "hono/cors"

import { HttpError } from "./errors.js"
import { EXPENSE_CATEGORIES, isExpenseCategory, isSource, splitFee, yuanToCents, type ExpenseCategory, type Source } from "./money.js"

const DAY = /^\d{4}-\d{2}-\d{2}$/

type Technician = { id: number; name: string; active: number }
type Service = { id: number; name: string; price_cents: number; active: number }
type ClockRow = {
  id: number
  occurred_on: string
  technician_id: number | null
  technician_name: string
  service_id: number | null
  service_name: string
  amount_cents: number
  source: Source
  note: string
}
type ExpenseRow = {
  id: number
  occurred_on: string
  category: ExpenseCategory
  amount_cents: number
  note: string
}

export function createApp(db: DatabaseSync) {
  const app = new Hono()
  app.onError((err, c) => {
    if (err instanceof HttpError) {
      const status = err.status === 404 ? 404 : err.status === 500 ? 500 : 400
      return c.json({ error: err.message }, status)
    }
    console.error(err)
    return c.json({ error: "记账服务出错了" }, 500)
  })
  app.use("/api/*", cors())

  function dayOf(value: unknown, fallback: string) {
    const day = String(value ?? fallback)
    if (!DAY.test(day)) throw new HttpError(400, "日期不对")
    return day
  }

  function rangeOf(fromQuery: string | undefined, toQuery: string | undefined) {
    const today = new Date()
    const todayText = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(today)
    const from = dayOf(fromQuery || todayText, todayText)
    const to = dayOf(toQuery || from, from)
    if (from > to) throw new HttpError(400, "日期范围不对")
    return { from, to }
  }

  function presentTech(row: Technician) {
    return { id: row.id, name: row.name, active: Boolean(row.active) }
  }

  function presentService(row: Service) {
    return { id: row.id, name: row.name, priceCents: row.price_cents, active: Boolean(row.active) }
  }

  function presentClock(row: ClockRow) {
    const split = splitFee(row.amount_cents)
    return {
      id: row.id,
      occurredOn: row.occurred_on,
      technicianId: row.technician_id,
      technicianName: row.technician_name,
      serviceId: row.service_id,
      serviceName: row.service_name,
      amountCents: row.amount_cents,
      incomeCents: split.incomeCents,
      technicianCents: split.technicianCents,
      source: row.source,
      note: row.note,
    }
  }

  function presentExpense(row: ExpenseRow) {
    return {
      id: row.id,
      occurredOn: row.occurred_on,
      category: row.category,
      amountCents: row.amount_cents,
      note: row.note,
    }
  }

  function getTech(id: number): Technician {
    const row = db.prepare(`SELECT id, name, active FROM technicians WHERE id = ?`).get(id) as Technician | undefined
    if (!row) throw new HttpError(400, "技师不存在")
    return row
  }

  function getService(id: number): Service {
    const row = db.prepare(`SELECT id, name, price_cents, active FROM services WHERE id = ?`).get(id) as
      | Service
      | undefined
    if (!row) throw new HttpError(400, "项目不存在")
    return row
  }

  function readName(value: unknown, max = 20) {
    const name = String(value ?? "").trim().slice(0, max)
    if (!name) throw new HttpError(400, "名字不能空")
    return name
  }

  app.get("/api/health", (c) => c.json({ ok: true }))

  app.get("/api/meta", (c) =>
    c.json({
      shopName: "林间按摩",
      expenseCategories: EXPENSE_CATEGORIES,
    }),
  )

  app.get("/api/catalog", (c) => {
    const technicians = db.prepare(`SELECT id, name, active FROM technicians ORDER BY active DESC, id`).all() as Technician[]
    const services = db
      .prepare(`SELECT id, name, price_cents, active FROM services ORDER BY active DESC, price_cents DESC, id`)
      .all() as Service[]
    return c.json({
      technicians: technicians.map(presentTech),
      services: services.map(presentService),
    })
  })

  app.post("/api/technicians", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown }
    const name = readName(body.name)
    try {
      const result = db.prepare(`INSERT INTO technicians (name) VALUES (?)`).run(name)
      const row = getTech(Number(result.lastInsertRowid))
      return c.json({ technician: presentTech(row) })
    } catch {
      throw new HttpError(400, "已经有这个技师")
    }
  })

  app.patch("/api/technicians/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const current = getTech(id)
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; active?: unknown }
    const name = body.name === undefined ? current.name : readName(body.name)
    const active = body.active === undefined ? current.active : body.active ? 1 : 0
    try {
      db.prepare(`UPDATE technicians SET name = ?, active = ? WHERE id = ?`).run(name, active, id)
    } catch {
      throw new HttpError(400, "已经有这个技师")
    }
    return c.json({ technician: presentTech(getTech(id)) })
  })

  app.post("/api/services", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; price?: unknown }
    const name = readName(body.name, 40)
    const price = yuanToCents(body.price ?? 0)
    try {
      const result = db.prepare(`INSERT INTO services (name, price_cents) VALUES (?, ?)`).run(name, price)
      return c.json({ service: presentService(getService(Number(result.lastInsertRowid))) })
    } catch {
      throw new HttpError(400, "已经有这个项目")
    }
  })

  app.patch("/api/services/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const current = getService(id)
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; price?: unknown; active?: unknown }
    const name = body.name === undefined ? current.name : readName(body.name, 40)
    const price = body.price === undefined ? current.price_cents : yuanToCents(body.price)
    const active = body.active === undefined ? current.active : body.active ? 1 : 0
    try {
      db.prepare(`UPDATE services SET name = ?, price_cents = ?, active = ? WHERE id = ?`).run(name, price, active, id)
    } catch {
      throw new HttpError(400, "已经有这个项目")
    }
    return c.json({ service: presentService(getService(id)) })
  })

  function readClock(
    body: {
      occurredOn?: unknown
      technicianId?: unknown
      serviceId?: unknown
      amount?: unknown
      source?: unknown
      note?: unknown
    },
    allowInactive = false,
  ) {
    const occurredOn = dayOf(body.occurredOn, "")
    const tech = getTech(Number(body.technicianId))
    const service = getService(Number(body.serviceId))
    if (!allowInactive && !tech.active) throw new HttpError(400, "这个技师已停用")
    if (!allowInactive && !service.active) throw new HttpError(400, "这个项目已停用")
    const source = body.source === undefined || body.source === "" ? "meituan" : body.source
    if (!isSource(source)) throw new HttpError(400, "来源请选美团、抖音或小红书")
    return {
      occurredOn,
      technicianId: tech.id,
      technicianName: tech.name,
      serviceId: service.id,
      serviceName: service.name,
      amountCents: yuanToCents(body.amount),
      source,
      note: String(body.note ?? "").trim().slice(0, 40),
    }
  }

  app.get("/api/books", (c) => {
    const { from, to } = rangeOf(c.req.query("from"), c.req.query("to"))
    const clocks = db
      .prepare(
        `SELECT id, occurred_on, technician_id, technician_name, service_id, service_name, amount_cents, source, note
         FROM clocks WHERE occurred_on >= ? AND occurred_on <= ? ORDER BY occurred_on DESC, id DESC`,
      )
      .all(from, to) as ClockRow[]
    const expenses = db
      .prepare(
        `SELECT id, occurred_on, category, amount_cents, note
         FROM expenses WHERE occurred_on >= ? AND occurred_on <= ? ORDER BY occurred_on DESC, id DESC`,
      )
      .all(from, to) as ExpenseRow[]
    const presentedClocks = clocks.map(presentClock)
    const incomeCents = presentedClocks.reduce((sum, row) => sum + row.incomeCents, 0)
    const technicianCents = presentedClocks.reduce((sum, row) => sum + row.technicianCents, 0)
    const feeCents = presentedClocks.reduce((sum, row) => sum + row.amountCents, 0)
    const expenseCents = expenses.reduce((sum, row) => sum + row.amount_cents, 0)

    const dayMap = new Map<string, { incomeCents: number; expenseCents: number }>()
    for (const row of presentedClocks) {
      const bucket = dayMap.get(row.occurredOn) ?? { incomeCents: 0, expenseCents: 0 }
      bucket.incomeCents += row.incomeCents
      dayMap.set(row.occurredOn, bucket)
    }
    for (const row of expenses) {
      const bucket = dayMap.get(row.occurred_on) ?? { incomeCents: 0, expenseCents: 0 }
      bucket.expenseCents += row.amount_cents
      dayMap.set(row.occurred_on, bucket)
    }
    const days = [...dayMap.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([day, bucket]) => ({ day, ...bucket, balanceCents: bucket.incomeCents - bucket.expenseCents }))

    const monthMap = new Map<string, { incomeCents: number; expenseCents: number }>()
    for (const day of days) {
      const month = day.day.slice(0, 7)
      const bucket = monthMap.get(month) ?? { incomeCents: 0, expenseCents: 0 }
      bucket.incomeCents += day.incomeCents
      bucket.expenseCents += day.expenseCents
      monthMap.set(month, bucket)
    }
    const months = [...monthMap.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([month, bucket]) => ({ month, ...bucket, balanceCents: bucket.incomeCents - bucket.expenseCents }))

    const techMap = new Map<string, { count: number; feeCents: number; technicianCents: number; incomeCents: number }>()
    for (const row of presentedClocks) {
      const bucket = techMap.get(row.technicianName) ?? { count: 0, feeCents: 0, technicianCents: 0, incomeCents: 0 }
      bucket.count += 1
      bucket.feeCents += row.amountCents
      bucket.technicianCents += row.technicianCents
      bucket.incomeCents += row.incomeCents
      techMap.set(row.technicianName, bucket)
    }
    const byTechnician = [...techMap.entries()]
      .map(([name, bucket]) => ({ name, ...bucket }))
      .sort((a, b) => b.technicianCents - a.technicianCents || b.feeCents - a.feeCents)

    const categoryMap = new Map<string, number>()
    for (const row of expenses) categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + row.amount_cents)
    const byCategory = [...categoryMap.entries()]
      .map(([category, amountCents]) => ({ category, amountCents }))
      .sort((a, b) => b.amountCents - a.amountCents)

    const sourceOrder = ["meituan", "douyin", "xiaohongshu"]
    const sourceMap = new Map<string, { count: number; incomeCents: number }>()
    for (const row of presentedClocks) {
      const bucket = sourceMap.get(row.source) ?? { count: 0, incomeCents: 0 }
      bucket.count += 1
      bucket.incomeCents += row.incomeCents
      sourceMap.set(row.source, bucket)
    }
    const bySource = sourceOrder
      .filter((source) => sourceMap.has(source))
      .map((source) => ({ source, ...sourceMap.get(source)! }))

    return c.json({
      from,
      to,
      feeCents,
      incomeCents,
      technicianCents,
      expenseCents,
      balanceCents: incomeCents - expenseCents,
      days,
      months,
      byTechnician,
      byCategory,
      bySource,
      clocks: presentedClocks,
      expenses: expenses.map(presentExpense),
    })
  })

  app.post("/api/clocks", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Parameters<typeof readClock>[0]
    const clock = readClock(body)
    const result = db
      .prepare(
        `INSERT INTO clocks
          (occurred_on, technician_id, technician_name, service_id, service_name, amount_cents, source, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        clock.occurredOn,
        clock.technicianId,
        clock.technicianName,
        clock.serviceId,
        clock.serviceName,
        clock.amountCents,
        clock.source,
        clock.note,
        new Date().toISOString(),
      )
    const row = db.prepare(`SELECT * FROM clocks WHERE id = ?`).get(Number(result.lastInsertRowid)) as ClockRow
    return c.json({ clock: presentClock(row) })
  })

  app.patch("/api/clocks/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const existing = db.prepare(`SELECT id FROM clocks WHERE id = ?`).get(id)
    if (!existing) throw new HttpError(404, "没有这笔上钟")
    const body = (await c.req.json().catch(() => ({}))) as Parameters<typeof readClock>[0]
    const clock = readClock(body, true)
    db.prepare(
      `UPDATE clocks
       SET occurred_on = ?, technician_id = ?, technician_name = ?, service_id = ?, service_name = ?,
           amount_cents = ?, source = ?, note = ?
       WHERE id = ?`,
    ).run(
      clock.occurredOn,
      clock.technicianId,
      clock.technicianName,
      clock.serviceId,
      clock.serviceName,
      clock.amountCents,
      clock.source,
      clock.note,
      id,
    )
    const row = db.prepare(`SELECT * FROM clocks WHERE id = ?`).get(id) as ClockRow
    return c.json({ clock: presentClock(row) })
  })

  app.delete("/api/clocks/:id", (c) => {
    const id = Number(c.req.param("id"))
    const result = db.prepare(`DELETE FROM clocks WHERE id = ?`).run(id)
    if (Number(result.changes) === 0) throw new HttpError(404, "没有这笔上钟")
    return c.json({ ok: true })
  })

  app.post("/api/expenses", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      occurredOn?: unknown
      category?: unknown
      amount?: unknown
      note?: unknown
    }
    const occurredOn = dayOf(body.occurredOn, "")
    if (!isExpenseCategory(body.category)) throw new HttpError(400, "支出类型不对")
    const amountCents = yuanToCents(body.amount)
    if (amountCents === 0) throw new HttpError(400, "支出金额要大于 0")
    const note = String(body.note ?? "").trim().slice(0, 40)
    const result = db
      .prepare(
        `INSERT INTO expenses (occurred_on, category, amount_cents, note, created_at) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(occurredOn, body.category, amountCents, note, new Date().toISOString())
    const row = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(Number(result.lastInsertRowid)) as ExpenseRow
    return c.json({ expense: presentExpense(row) })
  })

  app.patch("/api/expenses/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const existing = db.prepare(`SELECT id FROM expenses WHERE id = ?`).get(id)
    if (!existing) throw new HttpError(404, "没有这笔支出")
    const body = (await c.req.json().catch(() => ({}))) as {
      occurredOn?: unknown
      category?: unknown
      amount?: unknown
      note?: unknown
    }
    const occurredOn = dayOf(body.occurredOn, "")
    if (!isExpenseCategory(body.category)) throw new HttpError(400, "支出类型不对")
    const amountCents = yuanToCents(body.amount)
    if (amountCents === 0) throw new HttpError(400, "支出金额要大于 0")
    const note = String(body.note ?? "").trim().slice(0, 40)
    db.prepare(`UPDATE expenses SET occurred_on = ?, category = ?, amount_cents = ?, note = ? WHERE id = ?`).run(
      occurredOn,
      body.category,
      amountCents,
      note,
      id,
    )
    const row = db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(id) as ExpenseRow
    return c.json({ expense: presentExpense(row) })
  })

  app.delete("/api/expenses/:id", (c) => {
    const id = Number(c.req.param("id"))
    const result = db.prepare(`DELETE FROM expenses WHERE id = ?`).run(id)
    if (Number(result.changes) === 0) throw new HttpError(404, "没有这笔支出")
    return c.json({ ok: true })
  })

  return app
}
