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

export function shanghaiLocalToIso(day: string, time: string): string {
  const [year, month, date] = day.split("-").map(Number)
  const [hour, minute] = time.split(":").map(Number)
  return new Date(Date.UTC(year, month - 1, date, hour - 8, minute, 0)).toISOString()
}
