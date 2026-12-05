import { useEffect, useState } from "react"

import { api } from "../api"
import { yuan } from "../format"
import type { Service, Technician } from "../types"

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
        <p className="formula">按价格从高到低。参考价是记账时的默认收入，每一笔仍可以改成实际到手。</p>
        {services.map((item) => (
          <div className="row" key={item.id}>
            <span className={item.active ? "" : "muted-name"}>
              {item.name}
              <small>{yuan(item.priceCents)}</small>
            </span>
            <button
              className="textish"
              onClick={() => {
                api(`/api/services/${item.id}`, { method: "PATCH", body: { active: !item.active } })
                  .then(load)
                  .catch((err: Error) => setError(err.message))
              }}
            >
              {item.active ? "停用" : "恢复"}
            </button>
          </div>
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
