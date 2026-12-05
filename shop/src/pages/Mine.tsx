import { useEffect, useState } from "react"

import { api } from "../api"
import { CLOCK, ROLE, shanghaiToday, yuan } from "../format"
import { useAuth } from "../auth"

type ClockLine = {
  name: string
  clockType: string
  commissionCents: number
  paidOn: string | null
  roomName: string
}

type Statement = {
  clocks: number
  commissionCents: number
  lines: ClockLine[]
  openLines: ClockLine[]
}

export function MinePage() {
  const auth = useAuth()
  const user = auth.user
  const [statement, setStatement] = useState<Statement | null>(null)
  const [range, setRange] = useState<"today" | "month">("today")

  useEffect(() => {
    if (user?.role !== "tech") return
    const today = shanghaiToday()
    const from = range === "today" ? today : `${today.slice(0, 8)}01`
    api<Statement>(`/api/me/statement?from=${from}&to=${today}`).then(setStatement)
  }, [user, range])

  if (!user) return null

  return (
    <>
      <p className="eyebrow">{ROLE[user.role]}</p>
      <h1 className="mine-name">{user.name}</h1>
      {user.role === "tech" && statement && (
        <>
          <div className="chips" style={{ marginTop: 16 }}>
            <button className={range === "today" ? "chip on" : "chip"} onClick={() => setRange("today")}>
              今天
            </button>
            <button className={range === "month" ? "chip on" : "chip"} onClick={() => setRange("month")}>
              本月
            </button>
          </div>
          <div className="stats">
            <div className="stat">
              <span>钟数</span>
              <b>{statement.clocks}</b>
            </div>
            <div className="stat">
              <span>提成</span>
              <b>{yuan(statement.commissionCents)}</b>
            </div>
          </div>
          {statement.openLines.length > 0 && (
            <div className="card clock-list">
              <strong>上钟中</strong>
              <p className="formula">结账后才计入提成。</p>
              {statement.openLines.map((line, index) => (
                <div className="row" key={`open-${index}`}>
                  <span>
                    {line.roomName} · {line.name} · {CLOCK[line.clockType]}
                  </span>
                  <span>{yuan(line.commissionCents)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="card clock-list">
            <strong>已结</strong>
            {statement.lines.map((line, index) => (
              <div className="row" key={`${line.paidOn}-${index}`}>
                <span>
                  {line.paidOn} · {line.roomName} · {line.name} · {CLOCK[line.clockType]}
                </span>
                <span>{yuan(line.commissionCents)}</span>
              </div>
            ))}
            {statement.lines.length === 0 && <p className="formula">这段时间还没有已结的钟。</p>}
          </div>
        </>
      )}
      {user.role !== "tech" && (
        <p className="formula" style={{ marginTop: 16 }}>
          前台和老板在房间里上钟、结账。老板用电脑打开后台，改价目、看月账、作废已结的单。
        </p>
      )}
      <button className="primary" onClick={auth.logout}>
        退出
      </button>
    </>
  )
}
