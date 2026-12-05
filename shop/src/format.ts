export const SOURCE: Record<string, string> = {
  meituan: "美团",
  douyin: "抖音",
  xiaohongshu: "小红书",
}

export const CATEGORY: Record<string, string> = {
  brush: "刷单",
  rent: "房租",
  utilities: "水电",
  supplies: "物料",
  other: "其他",
}

export function splitFee(cents: number): { technicianCents: number; incomeCents: number } {
  const technicianCents = Math.floor(cents / 2)
  return { technicianCents, incomeCents: cents - technicianCents }
}

export function centsFromYuanInput(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const [whole, frac = ""] = trimmed.split(".")
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"))
}

export function yuanInput(cents: number): string {
  const whole = Math.floor(Math.abs(cents) / 100)
  const frac = Math.abs(cents) % 100
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`
}

export function yuan(cents: number): string {
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(cents)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  const text = whole.toLocaleString("zh-CN")
  return frac === 0 ? `${sign}¥${text}` : `${sign}¥${text}.${String(frac).padStart(2, "0")}`
}

export function shanghaiToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number)
  const utc = new Date(Date.UTC(year, month - 1, date))
  utc.setUTCDate(utc.getUTCDate() + days)
  return utc.toISOString().slice(0, 10)
}

export function weekStart(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay()
  const delta = weekday === 0 ? -6 : 1 - weekday
  return addDays(day, delta)
}

export function weekEnd(day: string): string {
  return addDays(weekStart(day), 6)
}

export function shiftMonth(day: string, delta: number): string {
  const [year, month] = day.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 10)
}

export function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`
}

export function monthEnd(day: string): string {
  const [year, month] = day.split("-").map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

export function periodLabel(period: "day" | "week" | "month" | "year", day: string): string {
  const [year, month, date] = day.split("-")
  if (period === "year") return `${year}年`
  if (period === "month") return `${year}年${Number(month)}月`
  if (period === "week") return weekTitle(day)
  if (day === shanghaiToday()) return "今天"
  return `${year}年${Number(month)}月${Number(date)}日`
}

function weekTitle(day: string): string {
  const start = weekStart(day)
  const end = weekEnd(day)
  const [startYear, startMonth, startDate] = start.split("-")
  const [endYear, endMonth, endDate] = end.split("-")
  if (startYear === endYear && startMonth === endMonth) {
    return `${startYear}年${Number(startMonth)}月${Number(startDate)}日–${Number(endDate)}日`
  }
  if (startYear === endYear) {
    return `${startYear}年${Number(startMonth)}月${Number(startDate)}日–${Number(endMonth)}月${Number(endDate)}日`
  }
  return `${startYear}年${Number(startMonth)}月${Number(startDate)}日–${endYear}年${Number(endMonth)}月${Number(endDate)}日`
}

export function dayLabel(day: string): string {
  const [, month, date] = day.split("-")
  return `${Number(month)}月${Number(date)}日`
}

export function monthLabel(month: string): string {
  const [year, mon] = month.split("-")
  return `${year}年${Number(mon)}月`
}
