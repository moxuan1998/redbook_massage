export type Technician = { id: number; name: string; active: boolean }
export type Service = { id: number; name: string; priceCents: number; active: boolean }

export type Clock = {
  id: number
  occurredOn: string
  technicianId: number | null
  technicianName: string
  serviceId: number | null
  serviceName: string
  amountCents: number
  incomeCents: number
  technicianCents: number
  source: string
  note: string
}

export type Expense = {
  id: number
  occurredOn: string
  category: string
  amountCents: number
  note: string
}

export type Books = {
  from: string
  to: string
  feeCents: number
  incomeCents: number
  technicianCents: number
  expenseCents: number
  balanceCents: number
  days: Array<{ day: string; incomeCents: number; expenseCents: number; balanceCents: number }>
  months: Array<{ month: string; incomeCents: number; expenseCents: number; balanceCents: number }>
  byTechnician: Array<{ name: string; count: number; feeCents: number; technicianCents: number; incomeCents: number }>
  byCategory: Array<{ category: string; amountCents: number }>
  bySource: Array<{ source: string; count: number; incomeCents: number }>
  clocks: Clock[]
  expenses: Expense[]
}
