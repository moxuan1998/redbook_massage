const CLOCK = { queue: "排钟", point: "点钟", extra: "加钟" }
const METHOD = { cash: "现金", wechat: "微信", alipay: "支付宝", meituan: "美团", douyin: "抖音", other: "其他" }
const CATEGORY = { rent: "房租", utilities: "水电", supplies: "物料", stock: "进货", other: "其他" }
const ROLE = { boss: "老板", front: "前台", tech: "技师" }

function yuan(cents) {
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(cents || 0)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  return frac === 0 ? `${sign}¥${whole}` : `${sign}¥${whole}.${String(frac).padStart(2, "0")}`
}

function elapsed(iso) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `${min} 分钟`
  return `${Math.floor(min / 60)} 小时 ${min % 60} 分`
}

module.exports = { CLOCK, METHOD, CATEGORY, ROLE, yuan, elapsed }
