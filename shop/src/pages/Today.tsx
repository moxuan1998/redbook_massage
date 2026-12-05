import { useEffect, useState } from "react"

import { api } from "../api"
import { CATEGORY, METHOD, yuan } from "../format"
import { useAuth } from "../auth"
import type { Report } from "../types"

export function TodayPage() {
  const { user } = useAuth()
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState("")

  function load() {
    api<Report>("/api/today")
      .then(setReport)
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  if (!report) return error ? <div className="error">{error}</div> : <div className="loading">正在算今天的账</div>

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{report.from}</p>
          <h1>今日</h1>
        </div>
      </header>
      {report.closed && (
        <div className="banner">
          {report.changedAfterClose ? "今天已经日结，之后又改过账。" : "今天已经日结。再改账只有老板可以。"}
        </div>
      )}
      <div className="card">
        <span className="sheet-label">实收</span>
        <div className="hero-num">{yuan(report.receivedCents)}</div>
        <p className="formula">{report.orderCount} 张已结账单 · 标价 {yuan(report.listCents)}</p>
      </div>
      <div className="stats">
        <div className="stat">
          <span>技师提成</span>
          <b>{yuan(report.commissionCents)}</b>
        </div>
        <div className="stat">
          <span>开支</span>
          <b>{yuan(report.expenseCents)}</b>
        </div>
        <div className="stat">
          <span>结余</span>
          <b>{yuan(report.balanceCents)}</b>
        </div>
        <div className="stat">
          <span>现金应留</span>
          <b>{yuan(report.cashOnHandCents)}</b>
        </div>
      </div>
      <p className="formula">结余 = 实收 − 提成 − 开支。现金应留 = 现金实收 − 现金开支，用来对抽屉。</p>
      <div className="card" style={{ marginTop: 12 }}>
        <strong>钱从哪来</strong>
        {report.byMethod.filter((row) => row.receivedCents > 0).map((row) => (
          <div className="row" key={row.method}>
            <span>{METHOD[row.method] || row.method}</span>
            <span>{yuan(row.receivedCents)}</span>
          </div>
        ))}
        {report.byMethod.every((row) => row.receivedCents === 0) && <p className="formula">今天还没有实收。</p>}
      </div>
      <div className="card">
        <strong>技师</strong>
        {report.byTech.map((tech) => (
          <div className="row" key={tech.id}>
            <span>
              {tech.name} · {tech.clocks} 钟
            </span>
            <span>{yuan(tech.commissionCents)}</span>
          </div>
        ))}
      </div>
      {report.byCategory.length > 0 && (
        <div className="card">
          <strong>开支</strong>
          {report.byCategory.map((row) => (
            <div className="row" key={row.category}>
              <span>{CATEGORY[row.category] || row.category}</span>
              <span>{yuan(row.amountCents)}</span>
            </div>
          ))}
        </div>
      )}
      {user?.role === "boss" && !report.closed && (
        <button
          className="primary"
          onClick={() => {
            api("/api/day-closes", { method: "POST", body: {} })
              .then(load)
              .catch((err: Error) => setError(err.message))
          }}
        >
          日结并锁账
        </button>
      )}
      {error && <div className="error">{error}</div>}
    </>
  )
}
