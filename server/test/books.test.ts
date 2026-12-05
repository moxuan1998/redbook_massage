import assert from "node:assert/strict"
import test from "node:test"

import { DatabaseSync } from "node:sqlite"

import { createApp } from "../src/app.js"
import { migrate, seed } from "../src/db.js"
import { addCalendarDays, shanghaiDate } from "../src/dates.js"

function setup() {
  const db = new DatabaseSync(":memory:")
  migrate(db)
  seed(db)
  return createApp(db)
}

async function login(app: ReturnType<typeof createApp>, username: string, pin: string) {
  const res = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, pin }),
  })
  assert.equal(res.status, 200)
  const body = (await res.json()) as { token: string }
  return body.token
}

function auth(token: string, extra?: Record<string, string>): HeadersInit {
  return { authorization: `Bearer ${token}`, "content-type": "application/json", ...extra }
}

test("today books count real receipts, commission, and cash in the drawer", async () => {
  const app = setup()
  const token = await login(app, "chen", "1111")
  const res = await app.request("/api/today", { headers: auth(token) })
  assert.equal(res.status, 200)
  const today = (await res.json()) as {
    listCents: number
    receivedCents: number
    commissionCents: number
    expenseCents: number
    balanceCents: number
    cashOnHandCents: number
    orderCount: number
  }
  assert.equal(today.orderCount, 4)
  assert.equal(today.listCents, 69000)
  assert.equal(today.receivedCents, 59400)
  assert.equal(today.commissionCents, 18500)
  assert.equal(today.expenseCents, 8600)
  assert.equal(today.balanceCents, 32300)
  assert.equal(today.cashOnHandCents, 12800)
})

test("opening a room locks point-clock commission, then checkout must balance", async () => {
  const app = setup()
  const token = await login(app, "chen", "1111")
  const rooms = (await (await app.request("/api/rooms", { headers: auth(token) })).json()) as {
    rooms: Array<{ id: number; name: string; order: { id: number } | null }>
  }
  const idle = rooms.rooms.find((room) => room.name === "106")
  assert.ok(idle)
  const services = (await (await app.request("/api/services", { headers: auth(token) })).json()) as {
    services: Array<{ id: number; name: string }>
  }
  const spa = services.services.find((item) => item.name === "精油SPA")
  const staff = (await (await app.request("/api/auth/staff")).json()) as {
    staff: Array<{ id: number; username: string }>
  }
  const hai = staff.staff.find((person) => person.username === "hai")
  assert.ok(spa && hai)

  const opened = await app.request(`/api/rooms/${idle.id}/open`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ serviceId: spa.id, technicianId: hai.id, clockType: "point" }),
  })
  assert.equal(opened.status, 200)
  const order = ((await opened.json()) as { order: { id: number; lines: Array<{ commissionCents: number }> } }).order
  assert.equal(order.lines[0].commissionCents, 9000)

  const again = await app.request(`/api/rooms/${idle.id}/open`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ serviceId: spa.id, technicianId: hai.id, clockType: "queue" }),
  })
  assert.equal(again.status, 409)

  const short = await app.request(`/api/orders/${order.id}/checkout`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ received: 298, payments: [{ method: "wechat", amount: 200 }] }),
  })
  assert.equal(short.status, 400)

  const paid = await app.request(`/api/orders/${order.id}/checkout`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      received: 260,
      note: "抖音到手",
      payments: [
        { method: "douyin", amount: 200 },
        { method: "cash", amount: 60 },
      ],
    }),
  })
  assert.equal(paid.status, 200)
  const paidOrder = ((await paid.json()) as { order: { receivedCents: number; listCents: number; status: string } }).order
  assert.equal(paidOrder.status, "paid")
  assert.equal(paidOrder.listCents, 29800)
  assert.equal(paidOrder.receivedCents, 26000)

  const today = (await (await app.request("/api/today", { headers: auth(token) })).json()) as {
    receivedCents: number
    commissionCents: number
    cashOnHandCents: number
  }
  assert.equal(today.receivedCents, 59400 + 26000)
  assert.equal(today.commissionCents, 18500 + 9000)
  assert.equal(today.cashOnHandCents, 12800 + 6000)
})

test("a technician cannot open a room and only sees their own clocks", async () => {
  const app = setup()
  const token = await login(app, "qiang", "2222")
  const rooms = await app.request("/api/rooms", { headers: auth(token) })
  assert.equal(rooms.status, 403)
  const statement = await app.request("/api/me/statement", { headers: auth(token) })
  assert.equal(statement.status, 200)
  const body = (await statement.json()) as {
    clocks: number
    commissionCents: number
    lines: Array<{ name: string }>
  }
  assert.equal(body.clocks, 1)
  assert.equal(body.commissionCents, 3000)
  assert.equal(body.lines[0].name, "足疗")
  const openLines = (body as { openLines: Array<{ roomName: string; name: string }> }).openLines
  assert.equal(openLines.length, 1)
  assert.equal(openLines[0].roomName, "102")
  assert.equal(openLines[0].name, "中式推拿")
})

test("after day close only the boss can void, and void reverses the books", async () => {
  const app = setup()
  const front = await login(app, "chen", "1111")
  const boss = await login(app, "lin", "0000")
  const closed = await app.request("/api/day-closes", {
    method: "POST",
    headers: auth(boss),
    body: JSON.stringify({ day: shanghaiDate() }),
  })
  assert.equal(closed.status, 200)

  const orders = (await (await app.request("/api/orders?status=paid", { headers: auth(front) })).json()) as {
    orders: Array<{ id: number; payments: Array<{ method: string }> }>
  }
  const cash = orders.orders.find((order) => order.payments.some((payment) => payment.method === "cash"))
  assert.ok(cash)

  const denied = await app.request(`/api/orders/${cash.id}/void`, {
    method: "POST",
    headers: auth(front),
    body: JSON.stringify({ reason: "点错技师" }),
  })
  assert.equal(denied.status, 403)

  const voided = await app.request(`/api/orders/${cash.id}/void`, {
    method: "POST",
    headers: auth(boss),
    body: JSON.stringify({ reason: "点错技师" }),
  })
  assert.equal(voided.status, 200)
  const today = (await (await app.request("/api/today", { headers: auth(boss) })).json()) as {
    receivedCents: number
    commissionCents: number
    cashOnHandCents: number
    changedAfterClose: boolean
  }
  assert.equal(today.receivedCents, 59400 - 12800)
  assert.equal(today.commissionCents, 18500 - 3000)
  assert.equal(today.cashOnHandCents, 0)
  assert.equal(today.changedAfterClose, true)
})

test("percent commission is calculated from the list price at clock-in", async () => {
  const app = setup()
  const boss = await login(app, "lin", "0000")
  const created = await app.request("/api/services", {
    method: "POST",
    headers: auth(boss),
    body: JSON.stringify({
      name: "体验推拿",
      durationMin: 30,
      price: 100,
      commissionType: "percent",
      commissionQueue: 20,
      commissionPoint: 30,
      commissionExtra: 15,
    }),
  })
  assert.equal(created.status, 200)
  const serviceId = ((await created.json()) as { service: { id: number } }).service.id
  const front = await login(app, "chen", "1111")
  const rooms = (await (await app.request("/api/rooms", { headers: auth(front) })).json()) as {
    rooms: Array<{ id: number; name: string }>
  }
  const room = rooms.rooms.find((item) => item.name === "106")
  const staff = (await (await app.request("/api/auth/staff")).json()) as {
    staff: Array<{ id: number; username: string }>
  }
  const mei = staff.staff.find((person) => person.username === "mei")
  assert.ok(room && mei)
  const opened = await app.request(`/api/rooms/${room.id}/open`, {
    method: "POST",
    headers: auth(front),
    body: JSON.stringify({ serviceId, technicianId: mei.id, clockType: "point" }),
  })
  const order = ((await opened.json()) as { order: { lines: Array<{ commissionCents: number }> } }).order
  assert.equal(order.lines[0].commissionCents, 3000)
})

test("an appointment starts as the same kind of order, with or without a room", async () => {
  const app = setup()
  const token = await login(app, "chen", "1111")
  const listed = await app.request("/api/appointments", { headers: auth(token) })
  assert.equal(listed.status, 200)
  const appointments = (
    (await listed.json()) as {
      appointments: Array<{ id: number; guestName: string; technicianName: string; startAt: string; status: string }>
    }
  ).appointments
  const seeded = appointments.find((row) => row.guestName === "李女士")
  assert.ok(seeded)
  assert.equal(seeded.technicianName, "大海")
  assert.equal(seeded.status, "booked")

  const staff = (await (await app.request("/api/auth/staff")).json()) as {
    staff: Array<{ id: number; username: string }>
  }
  const hai = staff.staff.find((person) => person.username === "hai")
  const qiang = staff.staff.find((person) => person.username === "qiang")
  const services = (await (await app.request("/api/services", { headers: auth(token) })).json()) as {
    services: Array<{ id: number; name: string }>
  }
  const spa = services.services.find((item) => item.name === "精油SPA")
  assert.ok(hai && qiang && spa)

  const tomorrow = addCalendarDays(shanghaiDate(), 1)
  const booked = await app.request("/api/appointments", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      technicianId: hai.id,
      serviceId: spa.id,
      day: tomorrow,
      time: "10:00",
      guestName: "王先生",
    }),
  })
  assert.equal(booked.status, 200)
  const bookedId = ((await booked.json()) as { appointment: { id: number } }).appointment.id
  const overlap = await app.request("/api/appointments", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      technicianId: hai.id,
      serviceId: spa.id,
      day: tomorrow,
      time: "10:30",
      guestName: "撞档",
    }),
  })
  assert.equal(overlap.status, 409)

  const started = await app.request(`/api/appointments/${bookedId}/start`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ roomId: null }),
  })
  assert.equal(started.status, 200)
  const startedBody = (await started.json()) as {
    order: { id: number; roomName: string; note: string; lines: Array<{ commissionCents: number }> }
  }
  assert.equal(startedBody.order.roomName, "预约")
  assert.equal(startedBody.order.note, "预约 王先生")
  assert.equal(startedBody.order.lines[0].commissionCents, 9000)

  const rooms = (await (await app.request("/api/rooms", { headers: auth(token) })).json()) as {
    rooms: Array<{ name: string; order: unknown }>
  }
  assert.equal(rooms.rooms.filter((room) => room.order).length, 3)

  const paid = await app.request(`/api/orders/${startedBody.order.id}/checkout`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ received: 298, payments: [{ method: "wechat", amount: 298 }] }),
  })
  assert.equal(paid.status, 200)
  const paidOrder = ((await paid.json()) as { order: { note: string } }).order
  assert.equal(paidOrder.note, "预约 王先生")
  const today = (await (await app.request("/api/today", { headers: auth(token) })).json()) as {
    receivedCents: number
    commissionCents: number
  }
  assert.equal(today.receivedCents, 59400 + 29800)
  assert.equal(today.commissionCents, 18500 + 9000)

  const later = await app.request("/api/appointments", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      technicianId: qiang.id,
      serviceId: spa.id,
      day: shanghaiDate(),
      time: "23:30",
      guestName: "还在钟上",
    }),
  })
  assert.equal(later.status, 200)
  const laterId = ((await later.json()) as { appointment: { id: number } }).appointment.id
  const blocked = await app.request(`/api/appointments/${laterId}/start`, {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ roomId: null }),
  })
  assert.equal(blocked.status, 409)

  const tech = await login(app, "qiang", "2222")
  const denied = await app.request("/api/appointments", { headers: auth(tech) })
  assert.equal(denied.status, 403)
})
