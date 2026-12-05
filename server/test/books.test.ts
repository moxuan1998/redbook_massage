import assert from "node:assert/strict"
import test from "node:test"

import { DatabaseSync } from "node:sqlite"

import { createApp } from "../src/app.js"
import { migrate, seed } from "../src/db.js"
import { addCalendarDays, monthEnd, monthStart, shanghaiDate } from "../src/dates.js"

function setup() {
  const db = new DatabaseSync(":memory:")
  migrate(db)
  seed(db)
  return createApp(db)
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

test("a clock and an expense land on that day, and nowhere else", async () => {
  const app = setup()
  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string }>
  }>(await app.request("/api/catalog"))
  const hai = catalog.technicians.find((person) => person.name === "大海")
  const foot = catalog.services.find((item) => item.name === "足疗")
  assert.ok(hai && foot)

  const created = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: hai.id, serviceId: foot.id, amount: 100, note: "美团到手" }),
  })
  assert.equal(created.status, 200)
  const clock = (await json<{ clock: { amountCents: number; note: string; technicianName: string } }>(created)).clock
  assert.equal(clock.amountCents, 10000)
  assert.equal(clock.technicianName, "大海")
  assert.equal(clock.note, "美团到手")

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
    byTechnician: Array<{ name: string; count: number; incomeCents: number }>
    byCategory: Array<{ category: string; amountCents: number }>
  }>(await app.request(`/api/books?from=${today}&to=${today}`))
  assert.equal(books.incomeCents, 10000)
  assert.equal(books.expenseCents, 3000)
  assert.equal(books.balanceCents, 7000)
  assert.equal(books.byTechnician[0].name, "大海")
  assert.equal(books.byTechnician[0].count, 1)
  assert.equal(books.byCategory[0].category, "brush")

  const yesterday = addCalendarDays(today, -1)
  const other = await json<{ incomeCents: number; expenseCents: number }>(
    await app.request(`/api/books?from=${yesterday}&to=${yesterday}`),
  )
  assert.equal(other.incomeCents, 0)
  assert.equal(other.expenseCents, 0)
})

test("month and year roll the same entries up, and a correction rewrites the total", async () => {
  const app = setup()
  const today = shanghaiDate()
  const catalog = await json<{
    technicians: Array<{ id: number; name: string }>
    services: Array<{ id: number; name: string; priceCents: number }>
  }>(await app.request("/api/catalog"))
  const mei = catalog.technicians.find((person) => person.name === "阿美")
  const neck = catalog.services.find((item) => item.name === "肩颈")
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
  assert.equal(month.incomeCents, 9800)
  assert.equal(month.expenseCents, 100000)
  assert.equal(month.days[0].day, today)
  assert.equal(month.months[0].month, today.slice(0, 7))

  const yearFrom = `${today.slice(0, 4)}-01-01`
  const yearTo = `${today.slice(0, 4)}-12-31`
  const year = await json<{ incomeCents: number; months: Array<{ month: string }> }>(
    await app.request(`/api/books?from=${yearFrom}&to=${yearTo}`),
  )
  assert.equal(year.incomeCents, 9800)
  assert.equal(year.months.length, 1)

  const patched = await app.request(`/api/clocks/${clockId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: mei.id, serviceId: neck.id, amount: 80 }),
  })
  assert.equal(patched.status, 200)
  const after = await json<{ incomeCents: number }>(await app.request(`/api/books?from=${today}&to=${today}`))
  assert.equal(after.incomeCents, 8000)

  const removed = await app.request(`/api/clocks/${clockId}`, { method: "DELETE" })
  assert.equal(removed.status, 200)
  const empty = await json<{ incomeCents: number; expenseCents: number }>(
    await app.request(`/api/books?from=${today}&to=${today}`),
  )
  assert.equal(empty.incomeCents, 0)
  assert.equal(empty.expenseCents, 100000)
})

test("catalog names can be added and turned off, and a bad amount is refused", async () => {
  const app = setup()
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
  const catalog = await json<{ services: Array<{ id: number; name: string }> }>(await app.request("/api/catalog"))
  const foot = catalog.services.find((item) => item.name === "足疗")
  assert.ok(foot)
  const refused = await app.request("/api/clocks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, technicianId: id, serviceId: foot.id, amount: 10 }),
  })
  assert.equal(refused.status, 400)
  const bad = await app.request("/api/expenses", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ occurredOn: today, category: "brush", amount: -1 }),
  })
  assert.equal(bad.status, 400)
})
