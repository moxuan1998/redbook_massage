import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

import { api } from "../api"
import { CLOCK, commissionPreview, shanghaiToday, yuan } from "../format"
import type { Room, Service, User } from "../types"

type Appointment = {
  id: number
  technicianName: string
  serviceId: number
  serviceName: string
  priceCents: number
  guestName: string
  clockType: string
  startAt: string
  durationMin: number
  status: "booked" | "in_service" | "done" | "cancelled"
  orderId: number | null
}

const STATUS: Record<Appointment["status"], string> = {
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

function defaultTime(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(Date.now() + 60 * 60_000))
  const hour = parts.find((part) => part.type === "hour")?.value ?? "15"
  return `${hour}:00`
}

export function AppointmentsPage() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<Appointment[]>([])
  const [creating, setCreating] = useState(false)
  const [starting, setStarting] = useState<Appointment | null>(null)
  const [error, setError] = useState("")

  function load() {
    api<{ appointments: Appointment[] }>("/api/appointments")
      .then((data) => setRows(data.appointments))
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  async function cancel(id: number) {
    setError("")
    await api(`/api/appointments/${id}/cancel`, { method: "POST" })
    load()
  }

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">店员</p>
          <h1>预约</h1>
        </div>
        <button className="primary" onClick={() => setCreating(true)}>
          新预约
        </button>
      </header>
      <p className="formula">按技师时段约。客人到了再开始，可以占房间，也可以不占。结账进同一本实收和提成。</p>
      {error && <div className="error">{error}</div>}
      {rows.length === 0 && <div className="card">今天还没有预约</div>}
      {rows.map((row) => (
        <div key={row.id} className="card">
          <div className="line-top">
            <strong>
              {shanghaiClock(row.startAt)} · {row.technicianName}
            </strong>
            <span>{STATUS[row.status]}</span>
          </div>
          <div className="sub">
            {row.serviceName} · {CLOCK[row.clockType]} · {row.durationMin} 分钟 · {yuan(row.priceCents)}
            {row.guestName ? ` · ${row.guestName}` : ""}
          </div>
          {row.status === "booked" && (
            <div className="actions" style={{ marginTop: 12 }}>
              <button className="ghost" onClick={() => setStarting(row)}>
                客人到了
              </button>
              <button
                className="ghost"
                onClick={() => {
                  void cancel(row.id).catch((err: Error) => setError(err.message))
                }}
              >
                取消
              </button>
            </div>
          )}
          {row.status === "in_service" && row.orderId && (
            <button className="primary" style={{ marginTop: 12 }} onClick={() => navigate(`/orders/${row.orderId}`)}>
              去结账
            </button>
          )}
        </div>
      ))}
      {creating && (
        <BookSheet
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false)
            load()
          }}
        />
      )}
      {starting && (
        <StartSheet
          appointment={starting}
          onClose={() => setStarting(null)}
          onStarted={(orderId) => navigate(`/orders/${orderId}`)}
        />
      )}
    </>
  )
}

function BookSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [services, setServices] = useState<Service[]>([])
  const [techs, setTechs] = useState<User[]>([])
  const [serviceId, setServiceId] = useState(0)
  const [technicianId, setTechnicianId] = useState(0)
  const [clockType, setClockType] = useState("point")
  const [day, setDay] = useState(shanghaiToday())
  const [time, setTime] = useState(defaultTime())
  const [guestName, setGuestName] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const service = services.find((item) => item.id === serviceId)

  useEffect(() => {
    Promise.all([api<{ services: Service[] }>("/api/services"), api<{ staff: User[] }>("/api/auth/staff")]).then(
      ([serviceData, staffData]) => {
        setServices(serviceData.services)
        setTechs(staffData.staff.filter((person) => person.role === "tech"))
      },
    )
  }, [])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>新预约</h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <span className="sheet-label">客人怎么称呼</span>
        <input className="field" value={guestName} placeholder="可以不填" onChange={(event) => setGuestName(event.target.value)} />
        <span className="sheet-label">哪一天、几点</span>
        <div className="split">
          <input className="field" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
          <input className="field" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </div>
        <span className="sheet-label">项目</span>
        {services.map((item) => (
          <button
            key={item.id}
            className={item.id === serviceId ? "choice on" : "choice"}
            onClick={() => setServiceId(item.id)}
          >
            {item.name}
            <small>
              {item.durationMin} 分钟 · {yuan(item.priceCents)}
            </small>
          </button>
        ))}
        <span className="sheet-label">技师</span>
        <div className="chips">
          {techs.map((tech) => (
            <button
              key={tech.id}
              className={tech.id === technicianId ? "chip on" : "chip"}
              onClick={() => setTechnicianId(tech.id)}
            >
              {tech.name}
            </button>
          ))}
        </div>
        <span className="sheet-label">钟型</span>
        <div className="chips">
          {["point", "queue", "extra"].map((clock) => (
            <button key={clock} className={clock === clockType ? "chip on" : "chip"} onClick={() => setClockType(clock)}>
              {CLOCK[clock]}
            </button>
          ))}
        </div>
        {service && (
          <p className="formula">到店开始后，提成按 {yuan(commissionPreview(service, clockType))} 锁定。</p>
        )}
        <button
          className="primary"
          disabled={!serviceId || !technicianId || !day || !time || pending}
          onClick={() => {
            setPending(true)
            api("/api/appointments", {
              method: "POST",
              body: { serviceId, technicianId, clockType, day, time, guestName },
            })
              .then(() => onDone())
              .catch((err: Error) => {
                setError(err.message)
                setPending(false)
              })
          }}
        >
          记下预约
        </button>
      </div>
    </div>
  )
}

function StartSheet({
  appointment,
  onClose,
  onStarted,
}: {
  appointment: Appointment
  onClose: () => void
  onStarted: (orderId: number) => void
}) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  useEffect(() => {
    api<{ rooms: Room[] }>("/api/rooms")
      .then((data) => setRooms(data.rooms.filter((room) => !room.order)))
      .catch((err: Error) => setError(err.message))
  }, [])

  function start(roomId: number | null) {
    setPending(true)
    setError("")
    api<{ order: { id: number } }>(`/api/appointments/${appointment.id}/start`, {
      method: "POST",
      body: { roomId },
    })
      .then((data) => onStarted(data.order.id))
      .catch((err: Error) => {
        setError(err.message)
        setPending(false)
      })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>
            {appointment.technicianName} · {appointment.serviceName}
          </h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <p className="formula">选一间空房，或者不占房间，直接开成预约单。</p>
        <button className="choice" disabled={pending} onClick={() => start(null)}>
          不占房间
          <small>账单上显示为预约</small>
        </button>
        {rooms.map((room) => (
          <button key={room.id} className="choice" disabled={pending} onClick={() => start(room.id)}>
            {room.name}
            {room.kind === "VIP" ? <small>VIP</small> : <small>空闲</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
