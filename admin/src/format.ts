export const CLOCK: Record<string, string> = { queue: "排钟", point: "点钟", extra: "加钟" }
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
export const ROLE: Record<string, string> = { boss: "老板", front: "前台", tech: "技师" }
export const STATUS: Record<string, string> = { open: "上钟中", paid: "已结", void: "作废" }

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

export function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`
}
