import { useEffect, useState } from "react"

import { useBoss } from "../App"
import { api } from "../api"
import { ROLE, yuan } from "../format"

type Service = {
  id: number
  name: string
  durationMin: number
  priceCents: number
  commissionType: "fixed" | "percent"
  commissionQueue: number
  commissionPoint: number
  commissionExtra: number
  active: boolean
}

type Room = { id: number; name: string; kind: string; active: boolean }
type Staff = { id: number; username: string; name: string; role: string; active: boolean }

export function CatalogPage() {
  const boss = useBoss()
  const [services, setServices] = useState<Service[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [error, setError] = useState("")
  const [draft, setDraft] = useState({
    name: "",
    durationMin: "60",
    price: "",
    commissionType: "fixed",
    commissionQueue: "",
    commissionPoint: "",
    commissionExtra: "",
  })

  function load() {
    if (!boss) {
      api<{ services: Service[] }>("/api/services")
        .then((data) => setServices(data.services))
        .catch((err: Error) => setError(err.message))
      return
    }
    Promise.all([
      api<{ services: Service[] }>("/api/services?all=1"),
      api<{ rooms: Room[] }>("/api/rooms/manage"),
      api<{ staff: Staff[] }>("/api/staff"),
    ])
      .then(([serviceData, roomData, staffData]) => {
        setServices(serviceData.services)
        setRooms(roomData.rooms)
        setStaff(staffData.staff)
      })
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [boss])

  function rateLabel(service: Service, value: number) {
    return service.commissionType === "percent" ? `${value}%` : yuan(value)
  }

  return (
    <>
      <h1>价目和人员</h1>
      <p className="lede">提成在上钟那一刻写进账单。这里改规则，只影响之后新上的钟。</p>
      {!boss && <p className="hint">前台可以看价目。改项目、房间和人员要老板登录。</p>}
      {error && <div className="error">{error}</div>}
      <div className="panel">
        <h2>项目</h2>
        <table>
          <thead>
            <tr>
              <th>名称</th>
              <th>时长</th>
              <th className="right">标价</th>
              <th>排钟 / 点钟 / 加钟</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {services.map((service) => (
              <tr key={service.id} className={service.active ? "" : "void"}>
                <td>{service.name}</td>
                <td>{service.durationMin} 分钟</td>
                <td className="right">{yuan(service.priceCents)}</td>
                <td>
                  {rateLabel(service, service.commissionQueue)} / {rateLabel(service, service.commissionPoint)} /{" "}
                  {rateLabel(service, service.commissionExtra)}
                </td>
                <td>
                  {boss && (
                    <button
                      className="btn"
                      onClick={() =>
                        api(`/api/services/${service.id}`, {
                          method: "PATCH",
                          body: { active: !service.active },
                        })
                          .then(load)
                          .catch((err: Error) => setError(err.message))
                      }
                    >
                      {service.active ? "停用" : "启用"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {boss && (
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault()
              api("/api/services", {
                method: "POST",
                body: {
                  ...draft,
                  durationMin: Number(draft.durationMin),
                  price: draft.price,
                },
              })
                .then(() => {
                  setDraft({ ...draft, name: "", price: "" })
                  load()
                })
                .catch((err: Error) => setError(err.message))
            }}
          >
            <label className="hint">
              项目名
              <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="hint">
              时长（分钟）
              <input value={draft.durationMin} onChange={(event) => setDraft({ ...draft, durationMin: event.target.value })} />
            </label>
            <label className="hint">
              标价（元）
              <input value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} />
            </label>
            <select value={draft.commissionType} onChange={(event) => setDraft({ ...draft, commissionType: event.target.value })}>
              <option value="fixed">固定提成（元）</option>
              <option value="percent">按标价比例</option>
            </select>
            <label className="hint">
              排钟提成
              <input value={draft.commissionQueue} onChange={(event) => setDraft({ ...draft, commissionQueue: event.target.value })} />
            </label>
            <label className="hint">
              点钟提成
              <input value={draft.commissionPoint} onChange={(event) => setDraft({ ...draft, commissionPoint: event.target.value })} />
            </label>
            <label className="hint">
              加钟提成
              <input value={draft.commissionExtra} onChange={(event) => setDraft({ ...draft, commissionExtra: event.target.value })} />
            </label>
            <button className="btn primary" type="submit">
              添加项目
            </button>
          </form>
        )}
      </div>
      {boss && (
        <>
          <RoomEditor rooms={rooms} onChange={load} onError={setError} />
          <StaffEditor staff={staff} onChange={load} onError={setError} />
        </>
      )}
    </>
  )
}

function RoomEditor({
  rooms,
  onChange,
  onError,
}: {
  rooms: Room[]
  onChange: () => void
  onError: (message: string) => void
}) {
  const [name, setName] = useState("")
  const [kind, setKind] = useState("普通")
  return (
    <div className="panel">
      <h2>房间</h2>
      <table>
        <tbody>
          {rooms.map((room) => (
            <tr key={room.id} className={room.active ? "" : "void"}>
              <td>
                {room.name} · {room.kind}
              </td>
              <td className="right">
                <button
                  className="btn"
                  onClick={() =>
                    api(`/api/rooms/${room.id}`, { method: "PATCH", body: { active: !room.active } })
                      .then(onChange)
                      .catch((err: Error) => onError(err.message))
                  }
                >
                  {room.active ? "停用" : "启用"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          api("/api/rooms", { method: "POST", body: { name, kind } })
            .then(() => {
              setName("")
              onChange()
            })
            .catch((err: Error) => onError(err.message))
        }}
      >
        <input placeholder="房号，例如 203" value={name} onChange={(event) => setName(event.target.value)} />
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option>普通</option>
          <option>VIP</option>
        </select>
        <button className="btn primary" type="submit">
          添加房间
        </button>
      </form>
    </div>
  )
}

function StaffEditor({
  staff,
  onChange,
  onError,
}: {
  staff: Staff[]
  onChange: () => void
  onError: (message: string) => void
}) {
  const [draft, setDraft] = useState({ name: "", username: "", pin: "", role: "tech" })
  return (
    <div className="panel">
      <h2>人员</h2>
      <table>
        <tbody>
          {staff.map((person) => (
            <tr key={person.id} className={person.active ? "" : "void"}>
              <td>
                {person.name} · {ROLE[person.role] || person.role}
                <div className="hint">{person.username}</div>
              </td>
              <td className="right">
                {person.role !== "boss" && (
                  <button
                    className="btn"
                    onClick={() =>
                      api(`/api/staff/${person.id}`, { method: "PATCH", body: { active: !person.active } })
                        .then(onChange)
                        .catch((err: Error) => onError(err.message))
                    }
                  >
                    {person.active ? "停用" : "启用"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          api("/api/staff", { method: "POST", body: draft })
            .then(() => {
              setDraft({ name: "", username: "", pin: "", role: "tech" })
              onChange()
            })
            .catch((err: Error) => onError(err.message))
        }}
      >
        <input placeholder="姓名" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        <input placeholder="登录名" value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })} />
        <input placeholder="4 位口令" value={draft.pin} onChange={(event) => setDraft({ ...draft, pin: event.target.value })} />
        <select value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })}>
          <option value="tech">技师</option>
          <option value="front">前台</option>
        </select>
        <button className="btn primary" type="submit">
          添加
        </button>
      </form>
    </div>
  )
}
