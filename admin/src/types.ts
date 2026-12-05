export type User = { id: number; username: string; name: string; role: "boss" | "front" | "tech" }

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
  byTech: Array<{ id: number; name: string; clocks: number; commissionCents: number }>
  byService: Array<{ name: string; count: number; listCents: number }>
  byCategory: Array<{ category: string; amountCents: number }>
}
