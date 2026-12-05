import type { DatabaseSync } from "node:sqlite"

import { PAYMENT_METHODS } from "./money.js"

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
  byMethod: Array<{ method: string; receivedCents: number; expenseCents: number }>
  byTech: Array<{
    id: number
    name: string
    clocks: number
    commissionCents: number
    listCents: number
  }>
  byService: Array<{ name: string; count: number; listCents: number }>
  byCategory: Array<{ category: string; amountCents: number }>
}

export function buildReport(db: DatabaseSync, from: string, to: string): Report {
  const totals = db
    .prepare(
      `SELECT COUNT(*) AS order_count,
              COALESCE(SUM(list_cents), 0) AS list_cents,
              COALESCE(SUM(received_cents), 0) AS received_cents
       FROM orders
       WHERE status = 'paid' AND paid_on >= ? AND paid_on <= ?`,
    )
    .get(from, to) as { order_count: number; list_cents: number; received_cents: number }

  const commission = db
    .prepare(
      `SELECT COALESCE(SUM(l.commission_cents), 0) AS commission_cents
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       WHERE o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?`,
    )
    .get(from, to) as { commission_cents: number }

  const expense = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cents), 0) AS expense_cents
       FROM expenses
       WHERE voided_at IS NULL AND occurred_on >= ? AND occurred_on <= ?`,
    )
    .get(from, to) as { expense_cents: number }

  const receivedRows = db
    .prepare(
      `SELECT p.method AS method, COALESCE(SUM(p.amount_cents), 0) AS amount_cents
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       WHERE o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?
       GROUP BY p.method`,
    )
    .all(from, to) as Array<{ method: string; amount_cents: number }>

  const expenseRows = db
    .prepare(
      `SELECT method, COALESCE(SUM(amount_cents), 0) AS amount_cents
       FROM expenses
       WHERE voided_at IS NULL AND occurred_on >= ? AND occurred_on <= ?
       GROUP BY method`,
    )
    .all(from, to) as Array<{ method: string; amount_cents: number }>

  const receivedMap = new Map(receivedRows.map((row) => [row.method, row.amount_cents]))
  const expenseMap = new Map(expenseRows.map((row) => [row.method, row.amount_cents]))
  const methods = [
    ...PAYMENT_METHODS,
    ...receivedRows.map((row) => row.method),
    ...expenseRows.map((row) => row.method),
  ]
  const uniqueMethods = [...new Set(methods)]
  const byMethod = uniqueMethods
    .map((method) => ({
      method,
      receivedCents: receivedMap.get(method) ?? 0,
      expenseCents: expenseMap.get(method) ?? 0,
    }))
    .filter((row) => row.receivedCents > 0 || row.expenseCents > 0)

  const byTech = db
    .prepare(
      `SELECT u.id AS id, u.name AS name,
              COUNT(*) AS clocks,
              COALESCE(SUM(l.commission_cents), 0) AS commission_cents,
              COALESCE(SUM(l.price_cents), 0) AS list_cents
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       JOIN users u ON u.id = l.technician_id
       WHERE o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?
       GROUP BY u.id
       ORDER BY commission_cents DESC, u.name`,
    )
    .all(from, to) as Array<{
    id: number
    name: string
    clocks: number
    commission_cents: number
    list_cents: number
  }>

  const byService = db
    .prepare(
      `SELECT l.name AS name, COUNT(*) AS count, COALESCE(SUM(l.price_cents), 0) AS list_cents
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       WHERE o.status = 'paid' AND o.paid_on >= ? AND o.paid_on <= ?
       GROUP BY l.name
       ORDER BY list_cents DESC`,
    )
    .all(from, to) as Array<{ name: string; count: number; list_cents: number }>

  const byCategory = db
    .prepare(
      `SELECT category, COALESCE(SUM(amount_cents), 0) AS amountCents
       FROM expenses
       WHERE voided_at IS NULL AND occurred_on >= ? AND occurred_on <= ?
       GROUP BY category
       ORDER BY amountCents DESC`,
    )
    .all(from, to) as Report["byCategory"]

  const receivedCents = Number(totals.received_cents)
  const commissionCents = Number(commission.commission_cents)
  const expenseCents = Number(expense.expense_cents)
  const cash = byMethod.find((row) => row.method === "cash")

  return {
    from,
    to,
    orderCount: Number(totals.order_count),
    listCents: Number(totals.list_cents),
    receivedCents,
    commissionCents,
    expenseCents,
    balanceCents: receivedCents - commissionCents - expenseCents,
    cashOnHandCents: (cash?.receivedCents ?? 0) - (cash?.expenseCents ?? 0),
    byMethod,
    byTech: byTech.map((row) => ({
      id: Number(row.id),
      name: row.name,
      clocks: Number(row.clocks),
      commissionCents: Number(row.commission_cents),
      listCents: Number(row.list_cents),
    })),
    byService: byService.map((row) => ({
      name: row.name,
      count: Number(row.count),
      listCents: Number(row.list_cents),
    })),
    byCategory,
  }
}
