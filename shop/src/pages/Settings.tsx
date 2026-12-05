import { useEffect, useState } from "react"

import { api } from "../api"
import { yuanInput } from "../format"
import type { Service, Technician } from "../types"

function ServiceEditor({
  item,
  onDone,
  onError,
}: {
  item: Service
  onDone: () => void
  onError: (message: string) => void
}) {
  const [name, setName] = useState(item.name)
  const [price, setPrice] = useState(yuanInput(item.priceCents))
  const [pending, setPending] = useState(false)

  useEffect(() => {
    setName(item.name)
    setPrice(yuanInput(item.priceCents))
  }, [item.name, item.priceCents])

  function save() {
    setPending(true)
    api(`/api/services/${item.id}`, { method: "PATCH", body: { name, price } })
      .then(() => {
        setPending(false)
        onDone()
      })
      .catch((err: Error) => {
        setPending(false)
        onError(err.message)
      })
  }

  return (
    <div className="service-row">
      <input
        className={item.active ? "field" : "field muted-name"}
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
      />
      {!item.active && <div className="sub">已停用，已经记下的账还在</div>}
      <div className="service-actions">
        <input className="field" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
        <button className="primary" disabled={pending || name.trim() === "" || price.trim() === ""} onClick={save}>
          保存
        </button>
        <button
          className="textish"
          onClick={() => {
            api(`/api/services/${item.id}`, { method: "PATCH", body: { active: !item.active } })
              .then(onDone)
              .catch((err: Error) => onError(err.message))
          }}
        >
          {item.active ? "停用" : "恢复"}
        </button>
      </div>
    </div>
  )
}

export function SettingsPage() {
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [techName, setTechName] = useState("")
  const [serviceName, setServiceName] = useState("")
  const [servicePrice, setServicePrice] = useState("")
  const [error, setError] = useState("")

  function load() {
    api<{ technicians: Technician[]; services: Service[] }>("/api/catalog")
      .then((data) => {
        setTechnicians(data.technicians)
        setServices(data.services)
      })
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">可配置</p>
          <h1>技师和项目</h1>
        </div>
      </header>
      <p className="formula">记账时从这里选。停用后不再出现在新账里，已经记下的名字还在。</p>
      {error && <div className="error">{error}</div>}

      <section className="card">
        <h2>技师</h2>
        {technicians.map((person) => (
          <div className="row" key={person.id}>
            <span className={person.active ? "" : "muted-name"}>{person.name}</span>
            <button
              className="textish"
              onClick={() => {
                api(`/api/technicians/${person.id}`, { method: "PATCH", body: { active: !person.active } })
                  .then(load)
                  .catch((err: Error) => setError(err.message))
              }}
            >
              {person.active ? "停用" : "恢复"}
            </button>
          </div>
        ))}
        <div className="add-row">
          <input className="field" value={techName} placeholder="新技师名字" onChange={(event) => setTechName(event.target.value)} />
          <button
            className="primary"
            onClick={() => {
              api("/api/technicians", { method: "POST", body: { name: techName } })
                .then(() => {
                  setTechName("")
                  load()
                })
                .catch((err: Error) => setError(err.message))
            }}
          >
            添加
          </button>
        </div>
      </section>

      <section className="card">
        <h2>项目</h2>
        <p className="formula">按价格从高到低。名字和参考价都可以改，不影响已经记下的账。</p>
        {services.map((item) => (
          <ServiceEditor key={item.id} item={item} onDone={load} onError={(message) => setError(message)} />
        ))}
        <div className="add-row">
          <input className="field" value={serviceName} placeholder="项目名" onChange={(event) => setServiceName(event.target.value)} />
          <input
            className="field"
            inputMode="decimal"
            value={servicePrice}
            placeholder="参考价"
            onChange={(event) => setServicePrice(event.target.value)}
          />
          <button
            className="primary"
            onClick={() => {
              api("/api/services", { method: "POST", body: { name: serviceName, price: servicePrice || 0 } })
                .then(() => {
                  setServiceName("")
                  setServicePrice("")
                  load()
                })
                .catch((err: Error) => setError(err.message))
            }}
          >
            添加
          </button>
        </div>
      </section>
    </>
  )
}
