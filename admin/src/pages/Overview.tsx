import { useEffect, useState } from "react"

import { useBoss } from "../App"
import { api } from "../api"
import { CATEGORY, METHOD, monthStart, shanghaiToday, yuan } from "../format"
import type { Report } from "../types"

export function OverviewPage() {
  const boss = useBoss()
  const today = shanghaiToday()
  const [from, setFrom] = useState(monthStart(today))
  const [to, setTo] = useState(today)
  const [report, setReport] = useState<Report | null>(null)
  const [shopName, setShopName] = useState("")
  const [error, setError] = useState("")

  function load(nextFrom = from, nextTo = to) {
    api<Report>(`/api/reports?from=${nextFrom}&to=${nextTo}`)
      .then(setReport)
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
    api<{ shopName: string }>("/api/me").then((data) => setShopName(data.shopName))
  }, [])

  if (!report) return error ? <div className="error">{error}</div> : <p className="lede">正在算账</p>

  return (
    <>
      <h1>这段时间的账</h1>
      <p className="lede">实收只算当天真正到账的钱。结余 = 实收 − 提成 − 开支。</p>
      {error && <div className="error">{error}</div>}
      <div className="filters">
        <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        <span>到</span>
        <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        <button className="btn" onClick={() => load()}>
          查看
        </button>
      </div>
      <div className="grid">
        <div className="stat">
          <span>实收</span>
          <strong>{yuan(report.receivedCents)}</strong>
        </div>
        <div className="stat">
          <span>标价</span>
          <strong>{yuan(report.listCents)}</strong>
        </div>
        <div className="stat">
          <span>提成</span>
          <strong>{yuan(report.commissionCents)}</strong>
        </div>
        <div className="stat">
          <span>结余</span>
          <strong>{yuan(report.balanceCents)}</strong>
        </div>
      </div>
      <div className="panel">
        <h2>支付方式 · 现金应留 {yuan(report.cashOnHandCents)}</h2>
        <table>
          <tbody>
            {report.byMethod.map((row) => (
              <tr key={row.method}>
                <td>{METHOD[row.method] || row.method}</td>
                <td className="right">实收 {yuan(row.receivedCents)}</td>
                <td className="right">开支 {yuan(row.expenseCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2>技师</h2>
        <table>
          <tbody>
            {report.byTech.map((tech) => (
              <tr key={tech.id}>
                <td>
                  {tech.name} · {tech.clocks} 钟
                </td>
                <td className="right">{yuan(tech.commissionCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel">
        <h2>项目</h2>
        <table>
          <tbody>
            {report.byService.map((item) => (
              <tr key={item.name}>
                <td>
                  {item.name} · {item.count} 钟
                </td>
                <td className="right">{yuan(item.listCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {report.byCategory.length > 0 && (
        <div className="panel">
          <h2>开支 {yuan(report.expenseCents)}</h2>
          <table>
            <tbody>
              {report.byCategory.map((row) => (
                <tr key={row.category}>
                  <td>{CATEGORY[row.category] || row.category}</td>
                  <td className="right">{yuan(row.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {boss && from === to && (
        <div className="panel">
          <h2>日结</h2>
          <p className="hint">
            {report.closed
              ? report.changedAfterClose
                ? "这一天已经日结，之后又改过账。"
                : "这一天已经日结。"
              : "日结之后，前台不能再作废这一天的账单和开支。新的收款仍可以记，会标成日结后补记。"}
          </p>
          {!report.closed && (
            <button
              className="btn primary"
              style={{ marginTop: 10 }}
              onClick={() =>
                api("/api/day-closes", { method: "POST", body: { day: from } })
                  .then(() => load())
                  .catch((err: Error) => setError(err.message))
              }
            >
              日结 {from}
            </button>
          )}
        </div>
      )}
      {boss && (
        <div className="panel">
          <h2>店名</h2>
          <div className="filters">
            <input value={shopName} onChange={(event) => setShopName(event.target.value)} />
            <button
              className="btn"
              onClick={() =>
                api("/api/settings", { method: "PATCH", body: { shopName } }).catch((err: Error) => setError(err.message))
              }
            >
              保存
            </button>
            <button
              className="btn danger"
              onClick={() => {
                if (!window.confirm("恢复演示数据？当前账单会被清掉。")) return
                api("/api/demo/reset", { method: "POST" }).then(() => window.location.reload())
              }}
            >
              恢复演示数据
            </button>
          </div>
        </div>
      )}
    </>
  )
}
