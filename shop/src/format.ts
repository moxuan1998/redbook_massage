export const CLOCK: Record<string, string> = {
  queue: "排钟",
  point: "点钟",
  extra: "加钟",
}

export const METHOD: Record<string, string> = {
  cash: "现金",
  wechat: "微信",
  alipay: "支付宝",
  meituan: "美团",
  douyin: "抖音",
  other: "其他",
}

export const CATEGORY: Record<string, string> = {
  rent: "房租",
  utilities: "水电",
  supplies: "物料",
  stock: "进货",
  other: "其他",
}

export const ROLE: Record<string, string> = {
  boss: "老板",
  front: "前台",
  tech: "技师",
}

export function yuan(cents: number): string {
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(cents)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  const text = whole.toLocaleString("zh-CN")
  return frac === 0 ? `${sign}¥${text}` : `${sign}¥${text}.${String(frac).padStart(2, "0")}`
}

export function elapsedMinutes(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
}

export function elapsedLabel(iso: string, now = Date.now()): string {
  const min = elapsedMinutes(iso, now)
  if (min < 60) return `${min} 分钟`
  const hours = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${hours} 小时 ${rest} 分` : `${hours} 小时`
}

export function shanghaiToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

export function parseYuan(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) return 0
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const [yuanPart, frac = ""] = trimmed.split(".")
  return Number(yuanPart) * 100 + Number(frac.padEnd(2, "0"))
}

export function commissionPreview(
  service: {
    priceCents: number
    commissionType: "fixed" | "percent"
    commissionQueue: number
    commissionPoint: number
    commissionExtra: number
  },
  clockType: string,
): number {
  const rate =
    clockType === "point"
      ? service.commissionPoint
      : clockType === "extra"
        ? service.commissionExtra
        : service.commissionQueue
  if (service.commissionType === "percent") return Math.round((service.priceCents * rate) / 100)
  return rate
}
