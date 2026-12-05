import { HttpError } from "./errors.js"

export type ClockType = "queue" | "point" | "extra"
export type CommissionType = "fixed" | "percent"

export const CLOCK_TYPES: ClockType[] = ["queue", "point", "extra"]

export const PAYMENT_METHODS = ["cash", "wechat", "alipay", "meituan", "douyin", "other"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const EXPENSE_CATEGORIES = ["rent", "utilities", "supplies", "stock", "other"] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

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

function assertCents(cents: number) {
  if (!Number.isInteger(cents) || cents < 0 || cents > 10_000_000) {
    throw new HttpError(400, "金额超出范围")
  }
}

export function commissionCents(
  priceCents: number,
  commissionType: CommissionType,
  rate: number,
): number {
  if (commissionType === "percent") {
    return Math.round((priceCents * rate) / 100)
  }
  return rate
}

export function clockRate(
  service: {
    commission_type: CommissionType
    commission_queue: number
    commission_point: number
    commission_extra: number
  },
  clockType: ClockType,
): number {
  if (clockType === "queue") return service.commission_queue
  if (clockType === "point") return service.commission_point
  return service.commission_extra
}

export function isClockType(value: unknown): value is ClockType {
  return value === "queue" || value === "point" || value === "extra"
}

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === "string" && (PAYMENT_METHODS as readonly string[]).includes(value)
}

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string" && (EXPENSE_CATEGORIES as readonly string[]).includes(value)
}
