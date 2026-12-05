import { useEffect, useState } from "react"

import { api } from "../api"
import { CATEGORY, CLOCK, METHOD, STATUS, shanghaiToday, yuan } from "../format"

type Order = {
  id: number
  roomName: string
  status: string
  paidOn: string | null
  listCents: number
  receivedCents: number
  note: string
  afterClose: boolean
  voidReason: string | null
  lines: Array<{ technicianName: string; name: string; clockType: string; commissionCents: number }>
  payments: Array<{ method: string; amountCents: number }>
}

type Appointment = {
  id: number
  technicianName: string
  serviceName: string
  guestName: string
  clockType: string
  startAt: string
  durationMin: number
  status: string
  roomName: string
}

const APPOINTMENT_STATUS: Record<string, string> = {
  booked: "待到店",
  in_service: "服务中",
  done: "已结",
  cancelled: "已取消",
}

function shanghaiClock(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso))
}

type Expense = {
  id: number
  category: string
  amountCents: number
  method: string
  note: string
  occurredOn: string
  voidedAt: string | null
  voidReason: string | null
}

export function BooksPage() {
  const today = shanghaiToday()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [orders, setOrders] = useState<Order[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [error, setError] = useState("")

  function load(nextFrom = from, nextTo = to) {
    Promise.all([
      api<{ orders: Order[] }>(`/api/orders?from=${nextFrom}&to=${nextTo}`),
      api<{ expenses: Expense[] }>(`/api/expenses?from=${nextFrom}&to=${nextTo}`),
      api<{ appointments: Appointment[] }>(`/api/appointments?from=${nextFrom}&to=${nextTo}`),
    ])
      .then(([orderData, expenseData, appointmentData]) => {
        setOrders(orderData.orders)
        setExpenses(expenseData.expenses)
        setAppointments(appointmentData.appointments)
      })
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  function voidOrder(order: Order) {
    const reason = window.prompt("作废原因")
    if (!reason) return
    api(`/api/orders/${order.id}/void`, { method: "POST", body: { reason } })
      .then(() => load())
      .catch((err: Error) => setError(err.message))
  }

  return (
    <>
      <h1>账单</h1>
      <p className="lede">已结的单不能直接删。作废会留下原因，并从当天的实收和提成里扣掉。</p>
      {error && <div className="error">{error}</div>}
      <div className="filters">
        <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        <button className="btn" onClick={() => load()}>
          查看
        </button>
      </div>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>房间</th>
              <th>项目</th>
              <th>状态</th>
              <th className="right">标价 / 实收</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className={order.status === "void" ? "void" : ""}>
                <td>
                  {order.roomName}
                  <div className="hint">{order.paidOn || "未结"}</div>
                </td>
                <td>
                  {order.lines.map((line, index) => (
                    <div key={index}>
                      {line.technicianName} {line.name} {CLOCK[line.clockType]} · 提成 {yuan(line.commissionCents)}
                    </div>
                  ))}
                  {order.note && <div className="hint">{order.note}</div>}
                  {order.voidReason && <div className="hint">作废：{order.voidReason}</div>}
                </td>
                <td>
                  {STATUS[order.status] || order.status}
                  {order.afterClose ? " · 日结后" : ""}
                </td>
                <td className="right">
                  {yuan(order.listCents)}
                  <div>{order.status === "paid" ? yuan(order.receivedCents) : "—"}</div>
                  <div className="hint">
                    {order.payments.map((payment) => `${METHOD[payment.method] || payment.method} ${yuan(payment.amountCents)}`).join(" ")}
                  </div>
                </td>
                <td>
                  {order.status !== "void" && (
                    <button className="btn danger" onClick={() => voidOrder(order)}>
                      作废
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2>预约</h2>
        <table>
          <tbody>
            {appointments.map((row) => (
              <tr key={row.id} className={row.status === "cancelled" ? "void" : ""}>
                <td>{shanghaiClock(row.startAt)}</td>
                <td>
                  {row.technicianName} {row.serviceName} {CLOCK[row.clockType]} · {row.durationMin} 分钟
                  {row.guestName ? ` · ${row.guestName}` : ""}
                  {row.roomName ? ` · ${row.roomName}` : ""}
                </td>
                <td className="right">{APPOINTMENT_STATUS[row.status] || row.status}</td>
              </tr>
            ))}
            {appointments.length === 0 && (
              <tr>
                <td>这段时间没有预约</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2>开支</h2>
        <table>
          <tbody>
            {expenses.map((row) => (
              <tr key={row.id} className={row.voidedAt ? "void" : ""}>
                <td>{row.occurredOn}</td>
                <td>
                  {CATEGORY[row.category] || row.category} · {METHOD[row.method] || row.method} {row.note}
                  {row.voidReason ? ` · ${row.voidReason}` : ""}
                </td>
                <td className="right">{yuan(row.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
