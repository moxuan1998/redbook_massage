import { useEffect, useState } from "react"

import { api } from "../api"
import { CATEGORY, METHOD, yuan } from "../format"
import { VoidSheet } from "./Order"

type Expense = {
  id: number
  category: string
  amountCents: number
  method: string
  note: string
  voidedAt: string | null
  voidReason: string | null
}

export function ExpensePage() {
  const [amount, setAmount] = useState("")
  const [category, setCategory] = useState("supplies")
  const [method, setMethod] = useState("cash")
  const [note, setNote] = useState("")
  const [rows, setRows] = useState<Expense[]>([])
  const [error, setError] = useState("")
  const [voidId, setVoidId] = useState<number | null>(null)

  function load() {
    api<{ expenses: Expense[] }>("/api/expenses")
      .then((data) => setRows(data.expenses))
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">今天</p>
          <h1>开支</h1>
        </div>
      </header>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <span className="sheet-label">金额</span>
        <input className="field" inputMode="decimal" placeholder="0" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <span className="sheet-label">类别</span>
        <div className="chips">
          {Object.entries(CATEGORY).map(([key, label]) => (
            <button key={key} className={key === category ? "chip on" : "chip"} onClick={() => setCategory(key)}>
              {label}
            </button>
          ))}
        </div>
        <span className="sheet-label">从哪出</span>
        <div className="chips">
          {Object.entries(METHOD).map(([key, label]) => (
            <button key={key} className={key === method ? "chip on" : "chip"} onClick={() => setMethod(key)}>
              {label}
            </button>
          ))}
        </div>
        <input className="field" placeholder="备注" value={note} onChange={(event) => setNote(event.target.value)} />
        <button
          className="primary"
          onClick={() => {
            api("/api/expenses", { method: "POST", body: { category, amount, method, note } })
              .then(() => {
                setAmount("")
                setNote("")
                load()
              })
              .catch((err: Error) => setError(err.message))
          }}
        >
          记下这笔
        </button>
      </div>
      {rows.map((row) => (
        <div className="card" key={row.id}>
          <div className="line-top">
            <strong>{CATEGORY[row.category] || row.category}</strong>
            <span>{yuan(row.amountCents)}</span>
          </div>
          <div className="line-meta">
            {METHOD[row.method] || row.method}
            {row.note ? ` · ${row.note}` : ""}
            {row.voidedAt ? ` · 已作废 ${row.voidReason || ""}` : ""}
          </div>
          {!row.voidedAt && (
            <button className="textish danger" onClick={() => setVoidId(row.id)}>
              作废
            </button>
          )}
        </div>
      ))}
      {voidId !== null && (
        <VoidSheet
          title="作废这笔开支"
          onClose={() => setVoidId(null)}
          onSubmit={async (reason) => {
            await api(`/api/expenses/${voidId}/void`, { method: "POST", body: { reason } })
            setVoidId(null)
            load()
          }}
        />
      )}
    </>
  )
}
