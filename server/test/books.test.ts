import assert from "node:assert/strict"
import test from "node:test"

import { createApp } from "../src/app.js"
import { applySchema, ensureMenu, openMemory, seed } from "../src/db.js"
import { addCalendarDays, monthEnd, monthStart, shanghaiDate, weekEnd, weekStart } from "../src/dates.js"

async function setup() {
  const db = await openMemory()
  await applySchema(db)
  await seed(db)
  return createApp(db)
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

test("a clock and an expense land on that day, and nowhere else", async () => {
  const app = await setup()
  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string }>
  }>(await app.request("/api/catalog"))
  assert.deepEqual(
    catalog.technicians.map((person) => person.name),
    ["千千", "婉婉", "老板"],
  )
  const hai = catalog.technicians.find((person) => person.name === "千千")
  const foot = catalog.services.find((item) => item.name === "组合套餐")
  assert.ok(hai && foot)

  const created = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: hai.id, serviceId: foot.id, amount: 100, note: "美团到手" }),
  })
  assert.equal(created.status, 200)
  const clock = (await json<{ clock: { amountCents: number; note: string; technicianName: string; source: string } }>(created)).clock
  assert.equal(clock.amountCents, 10000)
  assert.equal(clock.technicianName, "千千")
  assert.equal(clock.note, "美团到手")
  assert.equal(clock.source, "meituan")

  const spent = await app.request("/api/expenses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, category: "brush", amount: 30, note: "美团刷单" }),
  })
  assert.equal(spent.status, 200)

  const books = await json<{
    incomeCents: number
    expenseCents: number
    balanceCents: number
    technicianCents: number
    byTechnician: Array<{ name: string; count: number; technicianCents: number; incomeCents: number }>
    byCategory: Array<{ category: string; amountCents: number }>
    bySource: Array<{ source: string; incomeCents: number }>
  }>(await app.request(`/api/books?from=${today}&to=${today}`))
  assert.equal(books.incomeCents, 5000)
  assert.equal(books.technicianCents, 5000)
  assert.equal(books.expenseCents, 3000)
  assert.equal(books.balanceCents, 2000)
  assert.equal(books.byTechnician[0].name, "千千")
  assert.equal(books.byTechnician[0].count, 1)
  assert.equal(books.byTechnician[0].technicianCents, 5000)
  assert.equal(books.byCategory[0].category, "brush")
  assert.equal(books.bySource[0].source, "meituan")
  assert.equal(books.bySource[0].incomeCents, 5000)

  const priced = await json<{ services: Array<{ name: string; priceCents: number; active: boolean }> }>(
    await app.request("/api/catalog"),
  )
  const active = priced.services.filter((item) => item.active)
  assert.equal(active[0].name, "【店长主推】三法深层SPA 120分钟")
  assert.equal(active[0].priceCents, 97500)
  assert.equal(active[active.length - 1].name, "组合套餐")
  for (let i = 1; i < active.length; i += 1) {
    assert.ok(active[i - 1].priceCents >= active[i].priceCents)
  }

  const yesterday = addCalendarDays(today, -1)
  const other = await json<{ incomeCents: number; expenseCents: number }>(
    await app.request(`/api/books?from=${yesterday}&to=${yesterday}`),
  )
  assert.equal(other.incomeCents, 0)
  assert.equal(other.expenseCents, 0)
})

test("month and year roll the same entries up, and a correction rewrites the total", async () => {
  const app = await setup()
  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string; priceCents: number }>
  }>(await app.request("/api/catalog"))
  const mei = catalog.technicians.find((person) => person.name === "婉婉")
  const neck = catalog.services.find((item) => item.name === "古法足浴 80分钟")
  assert.ok(mei && neck)

  const created = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: mei.id, serviceId: neck.id, amount: neck.priceCents / 100 }),
  })
  const clockId = (await json<{ clock: { id: number } }>(created)).clock.id
  await app.request("/api/expenses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, category: "rent", amount: 1000, note: "房租" }),
  })

  const from = monthStart(today)
  const to = monthEnd(today)
  const month = await json<{
    incomeCents: number
    expenseCents: number
    days: Array<{ day: string; incomeCents: number }>
    months: Array<{ month: string; incomeCents: number; expenseCents: number }>
  }>(await app.request(`/api/books?from=${from}&to=${to}`))
  assert.equal(month.incomeCents, 19750)
  assert.equal(month.expenseCents, 100000)
  assert.equal(month.days[0].day, today)
  assert.equal(month.months[0].month, today.slice(0, 7))

  const yearFrom = `${today.slice(0, 4)}-01-01`
  const yearTo = `${today.slice(0, 4)}-12-31`
  const year = await json<{ incomeCents: number; months: Array<{ month: string }> }>(
    await app.request(`/api/books?from=${yearFrom}&to=${yearTo}`),
  )
  assert.equal(year.incomeCents, 19750)
  assert.equal(year.months.length, 1)

  const patched = await app.request(`/api/clocks/${clockId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: mei.id, serviceId: neck.id, amount: 80 }),
  })
  assert.equal(patched.status, 200)
  const after = await json<{ incomeCents: number }>(await app.request(`/api/books?from=${today}&to=${today}`))
  assert.equal(after.incomeCents, 4000)

  const removed = await app.request(`/api/clocks/${clockId}`, { method: "DELETE" })
  assert.equal(removed.status, 200)
  const empty = await json<{ incomeCents: number; expenseCents: number }>(
    await app.request(`/api/books?from=${today}&to=${today}`),
  )
  assert.equal(empty.incomeCents, 0)
  assert.equal(empty.expenseCents, 100000)
})

test("a week counts each technician's clocks and leaves out the days outside it", async () => {
  assert.equal(weekStart("2026-12-05"), "2026-11-30")
  assert.equal(weekEnd("2026-12-05"), "2026-12-06")
  assert.equal(weekStart("2026-12-06"), "2026-11-30")
  assert.equal(weekStart("2026-11-30"), "2026-11-30")

  const app = await setup()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string }>
  }>(await app.request("/api/catalog"))
  const qian = catalog.technicians.find((person) => person.name === "千千")
  const wan = catalog.technicians.find((person) => person.name === "婉婉")
  const item = catalog.services.find((service) => service.name === "组合套餐")
  assert.ok(qian && wan && item)
  for (const [person, occurredOn, amount] of [
    [qian, "2026-11-30", 52],
    [qian, "2026-12-06", 100],
    [wan, "2026-12-03", 80],
    [qian, "2026-11-29", 200],
  ] as const) {
    const res = await app.request("/api/clocks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ occurredOn, technicianId: person.id, serviceId: item.id, amount, source: "douyin" }),
    })
    assert.equal(res.status, 200)
  }

  const week = await json<{
    incomeCents: number
    byTechnician: Array<{ name: string; count: number; feeCents: number; technicianCents: number }>
    clocks: Array<{ technicianName: string; occurredOn: string; amountCents: number; technicianCents: number; serviceName: string }>
  }>(await app.request("/api/books?from=2026-11-30&to=2026-12-06"))
  assert.equal(week.incomeCents, (5200 + 10000 + 8000) / 2)
  const qianTotal = week.byTechnician.find((row) => row.name === "千千")
  const wanTotal = week.byTechnician.find((row) => row.name === "婉婉")
  assert.equal(qianTotal?.count, 2)
  assert.equal(qianTotal?.feeCents, 15200)
  assert.equal(qianTotal?.technicianCents, 7600)
  assert.equal(wanTotal?.count, 1)
  assert.equal(wanTotal?.technicianCents, 4000)
  assert.deepEqual(
    week.clocks.filter((clock) => clock.technicianName === "千千").map((clock) => clock.occurredOn),
    ["2026-12-06", "2026-11-30"],
  )
  assert.equal(week.clocks.some((clock) => clock.occurredOn === "2026-11-29"), false)

  const year = await json<{ byTechnician: Array<{ name: string; technicianCents: number }> }>(
    await app.request("/api/books?from=2026-01-01&to=2026-12-31"),
  )
  assert.equal(year.byTechnician.find((row) => row.name === "千千")?.technicianCents, (15200 + 20000) / 2)

  const odd = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: "2026-12-06", technicianId: wan.id, serviceId: item.id, amount: 10.01 }),
  })
  const oddClock = (await json<{ clock: { technicianCents: number; incomeCents: number; amountCents: number } }>(odd)).clock
  assert.equal(oddClock.amountCents, 1001)
  assert.equal(oddClock.technicianCents, 500)
  assert.equal(oddClock.incomeCents, 501)
})

test("catalog names can be added and turned off, and a bad amount is refused", async () => {
  const app = await setup()
  const added = await app.request("/api/technicians", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "小林" }),
  })
  assert.equal(added.status, 200)
  const id = (await json<{ technician: { id: number } }>(added)).technician.id
  const off = await app.request(`/api/technicians/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ active: false }),
  })
  assert.equal(off.status, 200)

  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string }>
  }>(await app.request("/api/catalog"))
  const foot = catalog.services.find((item) => item.name === "组合套餐")
  const hai = catalog.technicians.find((person) => person.name === "千千")
  assert.ok(foot && hai)
  const refused = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: id, serviceId: foot.id, amount: 10 }),
  })
  assert.equal(refused.status, 400)
  const badSource = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: hai.id, serviceId: foot.id, amount: 10, source: "wechat" }),
  })
  assert.equal(badSource.status, 400)
  assert.equal(((await badSource.json()) as { error: string }).error, "来源请选美团、抖音或小红书")
  const repriced = await app.request(`/api/services/${foot.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ price: 60 }),
  })
  assert.equal(repriced.status, 200)
  const saved = (await json<{ service: { priceCents: number; name: string } }>(repriced)).service
  assert.equal(saved.name, "组合套餐")
  assert.equal(saved.priceCents, 6000)
  const recorded = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: hai.id, serviceId: foot.id, amount: 52 }),
  })
  const clockId = (await json<{ clock: { id: number; serviceName: string } }>(recorded)).clock
  assert.equal(clockId.serviceName, "组合套餐")
  const renamed = await app.request(`/api/services/${foot.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "组合套餐改名" }),
  })
  assert.equal(renamed.status, 200)
  assert.equal((await json<{ service: { name: string } }>(renamed)).service.name, "组合套餐改名")
  const kept = await json<{ clocks: Array<{ id: number; serviceName: string }> }>(
    await app.request(`/api/books?from=${today}&to=${today}`),
  )
  assert.equal(kept.clocks.find((clock) => clock.id === clockId.id)?.serviceName, "组合套餐")
  const bad = await app.request("/api/expenses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, category: "brush", amount: -1 }),
  })
  assert.equal(bad.status, 400)
})

test("turning a service off keeps the clocks that already used it", async () => {
  const db = await openMemory()
  await applySchema(db)
  await seed(db)
  const app = createApp(db)
  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string; priceCents: number }>
  }>(await app.request("/api/catalog"))
  const person = catalog.technicians.find((row) => row.name === "老板")
  const service = catalog.services.find((row) => row.name === "【头等舱】60分钟")
  assert.ok(person && service)
  const created = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: person.id, serviceId: service.id, amount: 695 }),
  })
  const clock = (await json<{ clock: { id: number; serviceName: string; amountCents: number } }>(created)).clock

  const off = await app.request(`/api/services/${service.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ active: false, price: 1 }),
  })
  assert.equal(off.status, 200)
  await ensureMenu(db)

  const after = await json<{
    services: Array<{ id: number; name: string; priceCents: number; active: boolean }>
  }>(await app.request("/api/catalog"))
  const parked = after.services.find((row) => row.id === service.id)
  assert.ok(parked)
  assert.equal(parked.name, "【头等舱】60分钟")
  assert.equal(parked.active, false)
  assert.equal(parked.priceCents, 100)
  assert.equal(after.services.at(-1)?.id, service.id)

  const books = await json<{
    incomeCents: number
    clocks: Array<{ id: number; serviceName: string; amountCents: number; technicianName: string }>
  }>(await app.request(`/api/books?from=${today}&to=${today}`))
  const kept = books.clocks.find((row) => row.id === clock.id)
  assert.ok(kept)
  assert.equal(kept.serviceName, "【头等舱】60分钟")
  assert.equal(kept.technicianName, "老板")
  assert.equal(kept.amountCents, 69500)
  assert.equal(books.incomeCents, 34750)

  const refused = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: person.id, serviceId: service.id, amount: 10 }),
  })
  assert.equal(refused.status, 400)
})
