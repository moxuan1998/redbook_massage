export type Role = "boss" | "front" | "tech"

export type User = {
  id: number
  username: string
  name: string
  role: Role
}

export type Service = {
  id: number
  name: string
  durationMin: number
  priceCents: number
  commissionType: "fixed" | "percent"
  commissionQueue: number
  commissionPoint: number
  commissionExtra: number
  active: boolean
}

export type Line = {
  id: number
  serviceId: number | null
  technicianId: number
  technicianName: string
  clockType: "queue" | "point" | "extra"
  name: string
  durationMin: number
  priceCents: number
  commissionCents: number
  startedAt: string
}

export type Order = {
  id: number
  roomId: number | null
  roomName: string
  roomKind: string
  status: "open" | "paid" | "void"
  openedAt: string
  listCents: number
  receivedCents: number
  note: string
  afterClose: boolean
  voidReason: string | null
  lines: Line[]
  payments: Array<{ method: string; amountCents: number }>
}

export type Room = {
  id: number
  name: string
  kind: string
  order: Order | null
}

export type Report = {
  from: string
  to: string
  orderCount: number
  listCents: number
  receivedCents: number
  commissionCents: number
  expenseCents: number
  balanceCents: number
  cashOnHandCents: number
  closed: boolean
  changedAfterClose: boolean
  byMethod: Array<{ method: string; receivedCents: number; expenseCents: number }>
  byTech: Array<{ id: number; name: string; clocks: number; commissionCents: number; listCents: number }>
  byService: Array<{ name: string; count: number; listCents: number }>
  byCategory: Array<{ category: string; amountCents: number }>
}
