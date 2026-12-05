export function shanghaiDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

export function addCalendarDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number)
  const utc = new Date(Date.UTC(year, month - 1, date))
  utc.setUTCDate(utc.getUTCDate() + days)
  return utc.toISOString().slice(0, 10)
}

export function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`
}

export function monthEnd(day: string): string {
  const [year, month] = day.split("-").map(Number)
  const last = new Date(Date.UTC(year, month, 0))
  return last.toISOString().slice(0, 10)
}

export function weekStart(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay()
  const delta = weekday === 0 ? -6 : 1 - weekday
  return addCalendarDays(day, delta)
}

export function weekEnd(day: string): string {
  return addCalendarDays(weekStart(day), 6)
}

export function shiftMonth(day: string, delta: number): string {
  const [year, month] = day.split("-").map(Number)
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1))
  return shifted.toISOString().slice(0, 10)
}
