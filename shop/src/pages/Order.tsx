import { useEffect, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"

import { api } from "../api"
import { CLOCK, METHOD, elapsedLabel, parseYuan, yuan } from "../format"
import type { Order } from "../types"
import { ClockSheet } from "./Rooms"

const METHODS = ["cash", "wechat", "alipay", "meituan", "douyin", "other"]

export function OrderPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [order, setOrder] = useState<Order | null>(null)
  const [error, setError] = useState("")
  const [now, setNow] = useState(Date.now())
  const [mode, setMode] = useState<"extra" | "add" | "pay" | "void" | null>(null)

  async function load() {
    const data = await api<{ order: Order }>(`/api/orders/${id}`)
    setOrder(data.order)
  }

  useEffect(() => {
    void load().catch((err: Error) => setError(err.message))
    const timer = window.setInterval(() => setNow(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [id])

  if (!order) return error ? <div className="error">{error}</div> : <div className="loading">正在读这张单</div>
  const last = order.lines[order.lines.length - 1]

  return (
    <>
      <Link className="back" to={order.roomId ? "/rooms" : "/appointments"}>
        {order.roomId ? "返回房间" : "返回预约"}
      </Link>
      <header className="top">
        <div>
          <p className="eyebrow">{order.roomKind === "VIP" ? "VIP" : order.roomId ? "房间" : "预约"}</p>
          <h1>{order.roomName}</h1>
        </div>
        <div className="header-money">
          <span>{order.status === "open" ? "应收" : order.status === "paid" ? "实收" : "已作废"}</span>
          <strong>{yuan(order.status === "paid" ? order.receivedCents : order.listCents)}</strong>
        </div>
      </header>
      {error && <div className="error">{error}</div>}
      <div className="card">
        {order.lines.map((line) => (
          <div className="line" key={line.id}>
            <div className="line-top">
              <strong>
                {line.name} · {CLOCK[line.clockType]}
              </strong>
              <span>{yuan(line.priceCents)}</span>
            </div>
            <div className="line-meta">
              {line.technicianName} · 已上 {elapsedLabel(line.startedAt, now)} / {line.durationMin} 分钟 · 提成{" "}
              {yuan(line.commissionCents)}
            </div>
          </div>
        ))}
        {order.note && order.status === "open" && <p className="formula">{order.note}</p>}
        {order.status === "paid" && (
          <div className="line">
            <div className="line-meta">
              实收 {yuan(order.receivedCents)}
              {order.note ? ` · ${order.note}` : ""} ·{" "}
              {order.payments.map((payment) => `${METHOD[payment.method] || payment.method} ${yuan(payment.amountCents)}`).join("，")}
            </div>
          </div>
        )}
        {order.status === "void" && <p className="formula">作废原因：{order.voidReason}</p>}
      </div>
      {order.status === "open" && (
        <div className="actions">
          <button className="ghost" onClick={() => setMode("extra")}>
            加钟
          </button>
          <button className="ghost" onClick={() => setMode("add")}>
            加项目
          </button>
          <button className="primary" style={{ marginTop: 0 }} onClick={() => setMode("pay")}>
            结账
          </button>
        </div>
      )}
      {order.status === "open" && (
        <button className="textish danger" onClick={() => setMode("void")}>
          撤单
        </button>
      )}
      {mode === "extra" && last && (
        <ClockSheet
          title="加钟"
          submitLabel="记上一钟"
          lockClock="extra"
          initial={{ serviceId: last.serviceId ?? undefined, technicianId: last.technicianId }}
          onClose={() => setMode(null)}
          onSubmit={async (body) => {
            const data = await api<{ order: Order }>(`/api/orders/${order.id}/lines`, { method: "POST", body })
            setOrder(data.order)
            setMode(null)
          }}
        />
      )}
      {mode === "add" && (
        <ClockSheet
          title="加项目"
          submitLabel="加上"
          onClose={() => setMode(null)}
          onSubmit={async (body) => {
            const data = await api<{ order: Order }>(`/api/orders/${order.id}/lines`, { method: "POST", body })
            setOrder(data.order)
            setMode(null)
          }}
        />
      )}
      {mode === "pay" && (
        <PaySheet
          order={order}
          onClose={() => setMode(null)}
          onDone={() => navigate("/rooms")}
        />
      )}
      {mode === "void" && (
        <VoidSheet
          title="撤掉这张未结的单"
          onClose={() => setMode(null)}
          onSubmit={async (reason) => {
            await api(`/api/orders/${order.id}/void`, { method: "POST", body: { reason } })
            navigate("/rooms")
          }}
        />
      )}
    </>
  )
}

function PaySheet({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const [received, setReceived] = useState(String(order.listCents / 100))
  const [pays, setPays] = useState<Record<string, string>>({})
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const receivedCents = parseYuan(received)
  const entered = METHODS.reduce((sum, method) => sum + (parseYuan(pays[method] || "") ?? 0), 0)
  const remain = receivedCents === null ? null : receivedCents - entered

  function fill(method: string) {
    if (receivedCents === null) return
    const others = METHODS.reduce(
      (sum, item) => sum + (item === method ? 0 : parseYuan(pays[item] || "") ?? 0),
      0,
    )
    const rest = Math.max(0, receivedCents - others)
    setPays({ ...pays, [method]: rest ? String(rest / 100) : "" })
  }

  const diff = receivedCents === null ? 0 : order.listCents - receivedCents

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>结账</h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <span className="sheet-label">应收 {yuan(order.listCents)}，实收按今天真正到账的钱填。团购填店铺到手价。</span>
        <input className="field" inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} />
        {diff > 0 && <p className="formula">少收 {yuan(diff)}。提成仍按上钟时记下的金额，不跟着少收改。</p>}
        {diff < 0 && <p className="formula">多收 {yuan(-diff)}，一并记进实收。</p>}
        <span className="sheet-label">点一个方式，把剩余金额放进去</span>
        {METHODS.map((method) => (
          <div className="pay-row" key={method}>
            <button className="method" onClick={() => fill(method)}>
              {METHOD[method]}
            </button>
            <input
              className="field"
              style={{ margin: 0 }}
              inputMode="decimal"
              placeholder="金额"
              value={pays[method] || ""}
              onChange={(event) => setPays({ ...pays, [method]: event.target.value })}
            />
          </div>
        ))}
        <div className={remain === 0 ? "remain" : "remain bad"}>
          {remain === null ? "实收金额不对" : remain === 0 ? "支付已经对齐" : `还差 ${yuan(remain)}`}
        </div>
        <input className="field" placeholder="备注，例如美团到手" value={note} onChange={(event) => setNote(event.target.value)} />
        <button
          className="primary"
          disabled={pending || remain !== 0}
          onClick={() => {
            setPending(true)
            const payments = METHODS.filter((method) => (parseYuan(pays[method] || "") ?? 0) > 0).map((method) => ({
              method,
              amount: pays[method],
            }))
            api(`/api/orders/${order.id}/checkout`, {
              method: "POST",
              body: { received, payments, note },
            })
              .then(onDone)
              .catch((err: Error) => {
                setError(err.message)
                setPending(false)
              })
          }}
        >
          确认收款
        </button>
      </div>
    </div>
  )
}

export function VoidSheet({
  title,
  onClose,
  onSubmit,
}: {
  title: string
  onClose: () => void
  onSubmit: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <input className="field" placeholder="原因，至少两个字" value={reason} onChange={(event) => setReason(event.target.value)} />
        <button
          className="primary"
          onClick={() => onSubmit(reason).catch((err: Error) => setError(err.message))}
        >
          确认作废
        </button>
      </div>
    </div>
  )
}
