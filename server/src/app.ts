import { Hono } from "hono"

import type { Db } from "./db"
import { HttpError } from "./errors"
import { EXPENSE_CATEGORIES, isExpenseCategory, isSource, splitFee, yuanToCents, type ExpenseCategory, type Source } from "./money"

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

function duplicate(error: unknown) {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "23505") return true
  const message = error instanceof Error ? error.message : String(error)
  return /unique|duplicate/i.test(message)
}

function num(value: unknown) {
  return Number(value)
}

export function createApp(db: Db) {
  const app = new Hono()
  app.onError((err, c) => {
    if (err instanceof HttpError) {
      const status = err.status === 404 ? 404 : err.status === 500 ? 500 : 400
      return c.json({ error: err.message }, status)
    }
    console.error(err instanceof Error ? err.message : "记账服务出错了")
    return c.json({ error: "记账服务出错了" }, 500)
  })

  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origin = c.req.header("origin")
      if (origin && origin !== new URL(c.req.url).origin) throw new HttpError(400, "来源不对")
    }
    await next()
  })

  function dayOf(value: unknown, fallback: string) {
    const day = String(value ?? fallback)
    if (!DAY.test(day)) throw new HttpError(400, "日期不对")
    return day
  }

  function rangeOf(fromQuery: string | undefined, toQuery: string | undefined) {
    const todayText = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
    const from = dayOf(fromQuery || todayText, todayText)
    const to = dayOf(toQuery || from, from)
    if (from > to) throw new HttpError(400, "日期范围不对")
    return { from, to }
  }

  function presentTech(row: Technician) {
    return { id: num(row.id), name: row.name, active: num(row.active) === 1 }
  }

  function presentService(row: Service) {
    return { id: num(row.id), name: row.name, priceCents: num(row.price_cents), active: num(row.active) === 1 }
  }

  function presentClock(row: ClockRow) {
    const amountCents = num(row.amount_cents)
    const split = splitFee(amountCents)
    return {
      id: num(row.id),
      occurredOn: row.occurred_on,
      technicianId: row.technician_id === null ? null : num(row.technician_id),
      technicianName: row.technician_name,
      serviceId: row.service_id === null ? null : num(row.service_id),
      serviceName: row.service_name,
      amountCents,
      incomeCents: split.incomeCents,
      technicianCents: split.technicianCents,
      source: row.source,
      note: row.note,
    }
  }

  function presentExpense(row: ExpenseRow) {
    return {
      id: num(row.id),
      occurredOn: row.occurred_on,
      category: row.category,
      amountCents: num(row.amount_cents),
      note: row.note,
    }
  }

  async function getTech(id: number): Promise<Technician> {
    const row = await db.get<Technician>(`select id, name, active from technicians where id = $1`, [id])
    if (!row) throw new HttpError(400, "技师不存在")
    return row
  }

  async function getService(id: number): Promise<Service> {
    const row = await db.get<Service>(`select id, name, price_cents, active from services where id = $1`, [id])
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

  app.get("/api/catalog", async (c) => {
    const technicians = await db.all<Technician>(`select id, name, active from technicians order by active desc, id`)
    const services = await db.all<Service>(
      `select id, name, price_cents, active from services order by price_cents desc, id`,
    )
    return c.json({
      technicians: technicians.map(presentTech),
      services: services.map(presentService),
    })
  })

  app.post("/api/technicians", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown }
    const name = readName(body.name)
    try {
      const row = await db.get<{ id: number }>(`insert into technicians (name) values ($1) returning id`, [name])
      return c.json({ technician: presentTech(await getTech(num(row?.id))) })
    } catch (error) {
      if (duplicate(error)) throw new HttpError(400, "已经有这个技师")
      throw error
    }
  })

  app.patch("/api/technicians/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const current = await getTech(id)
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; active?: unknown }
    const name = body.name === undefined ? current.name : readName(body.name)
    const active = body.active === undefined ? num(current.active) : body.active ? 1 : 0
    try {
      await db.run(`update technicians set name = $1, active = $2 where id = $3`, [name, active, id])
    } catch (error) {
      if (duplicate(error)) throw new HttpError(400, "已经有这个技师")
      throw error
    }
    return c.json({ technician: presentTech(await getTech(id)) })
  })

  app.post("/api/services", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; price?: unknown }
    const name = readName(body.name, 40)
    const price = yuanToCents(body.price ?? 0)
    try {
      const row = await db.get<{ id: number }>(`insert into services (name, price_cents) values ($1, $2) returning id`, [
        name,
        price,
      ])
      return c.json({ service: presentService(await getService(num(row?.id))) })
    } catch (error) {
      if (duplicate(error)) throw new HttpError(400, "已经有这个项目")
      throw error
    }
  })

  app.patch("/api/services/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const current = await getService(id)
    const body = (await c.req.json().catch(() => ({}))) as { name?: unknown; price?: unknown; active?: unknown }
    const name = body.name === undefined ? current.name : readName(body.name, 40)
    const price = body.price === undefined ? num(current.price_cents) : yuanToCents(body.price)
    const active = body.active === undefined ? num(current.active) : body.active ? 1 : 0
    try {
      await db.run(`update services set name = $1, price_cents = $2, active = $3 where id = $4`, [name, price, active, id])
    } catch (error) {
      if (duplicate(error)) throw new HttpError(400, "已经有这个项目")
      throw error
    }
    return c.json({ service: presentService(await getService(id)) })
  })

  async function readClock(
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
    const tech = await getTech(Number(body.technicianId))
    const service = await getService(Number(body.serviceId))
    if (!allowInactive && num(tech.active) !== 1) throw new HttpError(400, "这个技师已停用")
    if (!allowInactive && num(service.active) !== 1) throw new HttpError(400, "这个项目已停用")
    const source = body.source === undefined || body.source === "" ? "meituan" : body.source
    if (!isSource(source)) throw new HttpError(400, "来源请选美团、抖音或小红书")
    return {
      occurredOn,
      technicianId: num(tech.id),
      technicianName: tech.name,
      serviceId: num(service.id),
      serviceName: service.name,
      amountCents: yuanToCents(body.amount),
      source,
      note: String(body.note ?? "").trim().slice(0, 40),
    }
  }

  app.get("/api/books", async (c) => {
    const { from, to } = rangeOf(c.req.query("from"), c.req.query("to"))
    const clocks = await db.all<ClockRow>(
      `select id, occurred_on, technician_id, technician_name, service_id, service_name, amount_cents, source, note
       from clocks where occurred_on >= $1 and occurred_on <= $2 order by occurred_on desc, id desc`,
      [from, to],
    )
    const expenses = await db.all<ExpenseRow>(
      `select id, occurred_on, category, amount_cents, note
       from expenses where occurred_on >= $1 and occurred_on <= $2 order by occurred_on desc, id desc`,
      [from, to],
    )
    const presentedClocks = clocks.map(presentClock)
    const incomeCents = presentedClocks.reduce((sum, row) => sum + row.incomeCents, 0)
    const technicianCents = presentedClocks.reduce((sum, row) => sum + row.technicianCents, 0)
    const feeCents = presentedClocks.reduce((sum, row) => sum + row.amountCents, 0)
    const expenseCents = expenses.reduce((sum, row) => sum + num(row.amount_cents), 0)

    const dayMap = new Map<string, { incomeCents: number; expenseCents: number }>()
    for (const row of presentedClocks) {
      const bucket = dayMap.get(row.occurredOn) ?? { incomeCents: 0, expenseCents: 0 }
      bucket.incomeCents += row.incomeCents
      dayMap.set(row.occurredOn, bucket)
    }
    for (const row of expenses) {
      const bucket = dayMap.get(row.occurred_on) ?? { incomeCents: 0, expenseCents: 0 }
      bucket.expenseCents += num(row.amount_cents)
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
    for (const row of expenses) categoryMap.set(row.category, (categoryMap.get(row.category) ?? 0) + num(row.amount_cents))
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
    const clock = await readClock(body)
    const inserted = await db.get<{ id: number }>(
      `insert into clocks
        (occurred_on, technician_id, technician_name, service_id, service_name, amount_cents, source, note, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [
        clock.occurredOn,
        clock.technicianId,
        clock.technicianName,
        clock.serviceId,
        clock.serviceName,
        clock.amountCents,
        clock.source,
        clock.note,
        new Date().toISOString(),
      ],
    )
    const row = await db.get<ClockRow>(`select * from clocks where id = $1`, [num(inserted?.id)])
    if (!row) throw new HttpError(500, "记账服务出错了")
    return c.json({ clock: presentClock(row) })
  })

  app.patch("/api/clocks/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const existing = await db.get(`select id from clocks where id = $1`, [id])
    if (!existing) throw new HttpError(404, "没有这笔上钟")
    const body = (await c.req.json().catch(() => ({}))) as Parameters<typeof readClock>[0]
    const clock = await readClock(body, true)
    await db.run(
      `update clocks
       set occurred_on = $1, technician_id = $2, technician_name = $3, service_id = $4, service_name = $5,
           amount_cents = $6, source = $7, note = $8
       where id = $9`,
      [
        clock.occurredOn,
        clock.technicianId,
        clock.technicianName,
        clock.serviceId,
        clock.serviceName,
        clock.amountCents,
        clock.source,
        clock.note,
        id,
      ],
    )
    const row = await db.get<ClockRow>(`select * from clocks where id = $1`, [id])
    if (!row) throw new HttpError(404, "没有这笔上钟")
    return c.json({ clock: presentClock(row) })
  })

  app.delete("/api/clocks/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const result = await db.run(`delete from clocks where id = $1`, [id])
    if (result.changes === 0) throw new HttpError(404, "没有这笔上钟")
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
    const inserted = await db.get<{ id: number }>(
      `insert into expenses (occurred_on, category, amount_cents, note, created_at) values ($1, $2, $3, $4, $5) returning id`,
      [occurredOn, body.category, amountCents, note, new Date().toISOString()],
    )
    const row = await db.get<ExpenseRow>(`select * from expenses where id = $1`, [num(inserted?.id)])
    if (!row) throw new HttpError(500, "记账服务出错了")
    return c.json({ expense: presentExpense(row) })
  })

  app.patch("/api/expenses/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const existing = await db.get(`select id from expenses where id = $1`, [id])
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
    await db.run(`update expenses set occurred_on = $1, category = $2, amount_cents = $3, note = $4 where id = $5`, [
      occurredOn,
      body.category,
      amountCents,
      note,
      id,
    ])
    const row = await db.get<ExpenseRow>(`select * from expenses where id = $1`, [id])
    if (!row) throw new HttpError(404, "没有这笔支出")
    return c.json({ expense: presentExpense(row) })
  })

  app.delete("/api/expenses/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const result = await db.run(`delete from expenses where id = $1`, [id])
    if (result.changes === 0) throw new HttpError(404, "没有这笔支出")
    return c.json({ ok: true })
  })

  return app
}
