import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

import { api } from "../api"
import { CLOCK, commissionPreview, elapsedLabel, elapsedMinutes, yuan } from "../format"
import { useAuth } from "../auth"
import type { Report, Room, Service, User } from "../types"

export function RoomsPage() {
  const { shopName } = useAuth()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState<Room[]>([])
  const [today, setToday] = useState<Report | null>(null)
  const [now, setNow] = useState(Date.now())
  const [opening, setOpening] = useState<Room | null>(null)
  const [error, setError] = useState("")

  async function load() {
    const [roomData, todayData] = await Promise.all([
      api<{ rooms: Room[] }>("/api/rooms"),
      api<Report>("/api/today"),
    ])
    setRooms(roomData.rooms)
    setToday(todayData)
  }

  useEffect(() => {
    void load().catch((err: Error) => setError(err.message))
    const timer = window.setInterval(() => {
      setNow(Date.now())
      void load().catch(() => undefined)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [])

  const busy = rooms.filter((room) => room.order).length

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">店内</p>
          <h1>{shopName}</h1>
        </div>
        <div className="header-money">
          <span>今日实收</span>
          <strong>{today ? yuan(today.receivedCents) : "—"}</strong>
        </div>
      </header>
      <p className="formula" style={{ marginBottom: 12 }}>
        {busy} 间在钟 · {rooms.length - busy} 间空闲。点空房上钟，点在钟的房间结账。
      </p>
      {error && <div className="error">{error}</div>}
      <div className="rooms">
        {rooms.map((room) => {
          const order = room.order
          const line = order?.lines[0]
          const overtime = line ? elapsedMinutes(line.startedAt, now) > line.durationMin : false
          return (
            <button
              key={room.id}
              className={order ? "room busy" : "room"}
              onClick={() => (order ? navigate(`/orders/${order.id}`) : setOpening(room))}
            >
              <div className="room-no">
                {room.name}
                {room.kind === "VIP" && <span className="kind">VIP</span>}
              </div>
              <div className="room-body">
                {line ? (
                  <>
                    <strong>
                      {line.technicianName} · {line.name}
                    </strong>
                    <div className={overtime ? "sub over" : "sub"}>
                      {CLOCK[line.clockType]} · {elapsedLabel(order!.openedAt, now)}
                      {order!.lines.length > 1 ? ` · 另 ${order!.lines.length - 1} 项` : ""}
                      {overtime ? " · 已超时" : ""}
                    </div>
                  </>
                ) : (
                  <strong>空闲</strong>
                )}
              </div>
            </button>
          )
        })}
      </div>
      {opening && (
        <ClockSheet
          title={`${opening.name} 上钟`}
          submitLabel="开始上钟"
          onClose={() => setOpening(null)}
          onSubmit={async (body) => {
            const data = await api<{ order: { id: number } }>(`/api/rooms/${opening.id}/open`, {
              method: "POST",
              body,
            })
            setOpening(null)
            navigate(`/orders/${data.order.id}`)
          }}
        />
      )}
    </>
  )
}

export function ClockSheet({
  title,
  submitLabel,
  initial,
  lockClock,
  onClose,
  onSubmit,
}: {
  title: string
  submitLabel: string
  initial?: { serviceId?: number; technicianId?: number; clockType?: string }
  lockClock?: string
  onClose: () => void
  onSubmit: (body: { serviceId: number; technicianId: number; clockType: string }) => Promise<void>
}) {
  const [services, setServices] = useState<Service[]>([])
  const [techs, setTechs] = useState<User[]>([])
  const [serviceId, setServiceId] = useState(initial?.serviceId ?? 0)
  const [technicianId, setTechnicianId] = useState(initial?.technicianId ?? 0)
  const [clockType, setClockType] = useState(lockClock || initial?.clockType || "queue")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const service = services.find((item) => item.id === serviceId)

  useEffect(() => {
    Promise.all([
      api<{ services: Service[] }>("/api/services"),
      api<{ staff: User[] }>("/api/auth/staff"),
    ]).then(([serviceData, staffData]) => {
      setServices(serviceData.services)
      setTechs(staffData.staff.filter((person) => person.role === "tech"))
    })
  }, [])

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
          {(lockClock ? [lockClock] : ["queue", "point", "extra"]).map((clock) => (
            <button
              key={clock}
              className={clock === clockType ? "chip on" : "chip"}
              onClick={() => setClockType(clock)}
            >
              {CLOCK[clock]}
            </button>
          ))}
        </div>
        {service && (
          <p className="formula">本钟提成 {yuan(commissionPreview(service, clockType))}，上钟后就按这个数记，之后改价目不影响这钟。</p>
        )}
        <button
          className="primary"
          disabled={!serviceId || !technicianId || pending}
          onClick={() => {
            setPending(true)
            onSubmit({ serviceId, technicianId, clockType })
              .catch((err: Error) => {
                setError(err.message)
                setPending(false)
              })
          }}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  )
}
