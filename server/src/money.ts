import { HttpError } from "./errors.js"

export const EXPENSE_CATEGORIES = ["brush", "rent", "utilities", "supplies", "other"] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

export const SOURCES = ["meituan", "douyin", "xiaohongshu"] as const
export type Source = (typeof SOURCES)[number]

export function isSource(value: unknown): value is Source {
  return typeof value === "string" && (SOURCES as readonly string[]).includes(value)
}

export function yuanToCents(input: unknown): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) throw new HttpError(400, "金额不对")
    const cents = Math.round(input * 100)
    if (Math.abs(input * 100 - cents) > 0.001) throw new HttpError(400, "金额最多两位小数")
    assertCents(cents)
    return cents
  }
  const text = String(input ?? "").trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new HttpError(400, "金额不对")
  const [yuan, frac = ""] = text.split(".")
  const cents = Number(yuan) * 100 + Number(frac.padEnd(2, "0"))
  assertCents(cents)
  return cents
}

export function splitFee(cents: number): { technicianCents: number; incomeCents: number } {
  const technicianCents = Math.floor(cents / 2)
  return { technicianCents, incomeCents: cents - technicianCents }
}

function assertCents(cents: number) {
  if (!Number.isInteger(cents) || cents < 0 || cents > 10_000_000) {
    throw new HttpError(400, "金额超出范围")
  }
}

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string" && (EXPENSE_CATEGORIES as readonly string[]).includes(value)
}
