import { useEffect, useState } from "react"

import { api } from "../api"
import {
  CATEGORY,
  SOURCE,
  addDays,
  dayLabel,
  monthEnd,
  monthLabel,
  monthStart,
  periodLabel,
  shanghaiToday,
  shiftMonth,
  weekEnd,
  weekStart,
  yuan,
} from "../format"
import type { Books, Clock, Expense, Service, Technician } from "../types"

type Period = "day" | "week" | "month" | "year"

function rangeOf(period: Period, day: string) {
  if (period === "day") return { from: day, to: day }
  if (period === "week") return { from: weekStart(day), to: weekEnd(day) }
  if (period === "month") return { from: monthStart(day), to: monthEnd(day) }
  const year = day.slice(0, 4)
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

export function BookPage() {
  const [period, setPeriod] = useState<Period>("day")
  const [day, setDay] = useState(shanghaiToday())
  const [books, setBooks] = useState<Books | null>(null)
  const [catalog, setCatalog] = useState<{ technicians: Technician[]; services: Service[] }>({
    technicians: [],
    services: [],
  })
  const [error, setError] = useState("")
  const [sheet, setSheet] = useState<"clock" | "expense" | null>(null)
  const [editingClock, setEditingClock] = useState<Clock | null>(null)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)

  const range = rangeOf(period, day)

  function load() {
    Promise.all([
      api<Books>(`/api/books?from=${range.from}&to=${range.to}`),
      api<{ technicians: Technician[]; services: Service[] }>("/api/catalog"),
    ])
      .then(([nextBooks, nextCatalog]) => {
        setBooks(nextBooks)
        setCatalog(nextCatalog)
        setError("")
      })
      .catch((err: Error) => setError(err.message))
  }

  useEffect(() => {
    load()
  }, [range.from, range.to])

  function shift(delta: number) {
    if (period === "day") setDay(addDays(day, delta))
    else if (period === "week") setDay(addDays(day, delta * 7))
    else if (period === "month") setDay(shiftMonth(day, delta))
    else setDay(`${Number(day.slice(0, 4)) + delta}-01-01`)
  }

  const activeTechs = catalog.technicians.filter((person) => person.active)
  const activeServices = catalog.services.filter((item) => item.active)

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">林间按摩</p>
          <h1 className={period === "week" ? "week-title" : ""}>{periodLabel(period, day)}</h1>
        </div>
      </header>
      <div className="segment">
        {(
          [
            ["day", "日"],
            ["week", "周"],
            ["month", "月"],
            ["year", "年"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} className={period === key ? "on" : ""} onClick={() => setPeriod(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="pager">
        <button onClick={() => shift(-1)}>上一段</button>
        <strong>
          {period === "day"
            ? day
            : period === "week"
              ? `${dayLabel(weekStart(day))}–${dayLabel(weekEnd(day))}`
              : period === "month"
                ? day.slice(0, 7)
                : day.slice(0, 4)}
        </strong>
        <button onClick={() => shift(1)}>下一段</button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="stats">
        <div>
          <span>收入</span>
          <strong>{books ? yuan(books.incomeCents) : "—"}</strong>
        </div>
        <div>
          <span>支出</span>
          <strong>{books ? yuan(books.expenseCents) : "—"}</strong>
        </div>
        <div>
          <span>结余</span>
          <strong>{books ? yuan(books.balanceCents) : "—"}</strong>
        </div>
      </div>
      <div className="actions">
        <button className="primary" onClick={() => setSheet("clock")}>
          记上钟
        </button>
        <button className="ghost" onClick={() => setSheet("expense")}>
          记支出
        </button>
      </div>
      <p className="formula">收入是这笔真正到手的钱。团购填店铺到手价。结余 = 收入 − 支出。</p>

      {books && books.bySource.length > 0 && (
        <section className="card">
          <h2>来源</h2>
          {books.bySource.map((row) => (
            <div className="row" key={row.source}>
              <span>
                {SOURCE[row.source] || row.source}
                <small>{row.count} 钟</small>
              </span>
              <strong>{yuan(row.incomeCents)}</strong>
            </div>
          ))}
        </section>
      )}

      {period === "day" && books && books.byTechnician.length > 0 && (
        <section className="card">
          <h2>技师</h2>
          {books.byTechnician.map((row) => (
            <div className="row" key={row.name}>
              <span>
                {row.name}
                <small>{row.count} 钟</small>
              </span>
              <strong>{yuan(row.incomeCents)}</strong>
            </div>
          ))}
        </section>
      )}

      {period !== "day" && books && (
        <section>
          <h2 className="section-title">技师上钟</h2>
          {books.byTechnician.length === 0 && <div className="card empty">这段时间还没有上钟</div>}
          {books.byTechnician.map((tech) => (
            <article className="card" key={tech.name}>
              <div className="line-top">
                <strong>{tech.name}</strong>
                <span>{yuan(tech.incomeCents)}</span>
              </div>
              <div className="sub">{tech.count} 钟</div>
              {books.clocks
                .filter((clock) => clock.technicianName === tech.name)
                .map((clock) => (
                  <button key={clock.id} className="clock-line" onClick={() => setEditingClock(clock)}>
                    <span>
                      {dayLabel(clock.occurredOn)} · {clock.serviceName}
                      <small>
                        {SOURCE[clock.source] || clock.source}
                        {clock.note ? ` · ${clock.note}` : ""}
                      </small>
                    </span>
                    <strong>{yuan(clock.amountCents)}</strong>
                  </button>
                ))}
            </article>
          ))}
        </section>
      )}

      {books && books.byCategory.length > 0 && (
        <section className="card">
          <h2>支出</h2>
          {books.byCategory.map((row) => (
            <div className="row" key={row.category}>
              <span>{CATEGORY[row.category] || row.category}</span>
              <strong>{yuan(row.amountCents)}</strong>
            </div>
          ))}
        </section>
      )}

      {period === "year" && books && (
        <section>
          <h2 className="section-title">各月</h2>
          {books.months.length === 0 && <div className="card empty">这一年还没有账</div>}
          {books.months.map((row) => (
            <button
              key={row.month}
              className="card tap"
              onClick={() => {
                setDay(`${row.month}-01`)
                setPeriod("month")
              }}
            >
              <div className="line-top">
                <strong>{monthLabel(row.month)}</strong>
                <span>{yuan(row.balanceCents)}</span>
              </div>
              <div className="sub">
                收入 {yuan(row.incomeCents)} · 支出 {yuan(row.expenseCents)}
              </div>
            </button>
          ))}
        </section>
      )}

      {period === "month" && books && (
        <section>
          <h2 className="section-title">每天</h2>
          {books.days.length === 0 && <div className="card empty">这个月还没有账</div>}
          {books.days.map((row) => (
            <button
              key={row.day}
              className="card tap"
              onClick={() => {
                setDay(row.day)
                setPeriod("day")
              }}
            >
              <div className="line-top">
                <strong>{dayLabel(row.day)}</strong>
                <span>{yuan(row.balanceCents)}</span>
              </div>
              <div className="sub">
                收入 {yuan(row.incomeCents)} · 支出 {yuan(row.expenseCents)}
              </div>
            </button>
          ))}
        </section>
      )}

      {period === "day" && books && (
        <section>
          <h2 className="section-title">上钟</h2>
          {books.clocks.length === 0 && <div className="card empty">今天还没有上钟</div>}
          {books.clocks.map((row) => (
            <button key={row.id} className="card tap" onClick={() => setEditingClock(row)}>
              <div className="line-top">
                <strong>
                  {row.technicianName} · {row.serviceName}
                </strong>
                <span>{yuan(row.amountCents)}</span>
              </div>
              <div className="sub">
                {SOURCE[row.source] || row.source}
                {row.note ? ` · ${row.note}` : ""}
              </div>
            </button>
          ))}
          <h2 className="section-title">支出</h2>
          {books.expenses.length === 0 && <div className="card empty">今天没有支出</div>}
          {books.expenses.map((row) => (
            <button key={row.id} className="card tap" onClick={() => setEditingExpense(row)}>
              <div className="line-top">
                <strong>{CATEGORY[row.category] || row.category}</strong>
                <span>{yuan(row.amountCents)}</span>
              </div>
              {row.note && <div className="sub">{row.note}</div>}
            </button>
          ))}
        </section>
      )}

      {sheet === "clock" && (
        <ClockSheet
          day={period === "day" ? day : shanghaiToday()}
          technicians={activeTechs}
          services={activeServices}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null)
            load()
          }}
        />
      )}
      {sheet === "expense" && (
        <ExpenseSheet
          day={period === "day" ? day : shanghaiToday()}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null)
            load()
          }}
        />
      )}
      {editingClock && (
        <ClockSheet
          day={editingClock.occurredOn}
          clock={editingClock}
          technicians={catalog.technicians.filter((person) => person.active || person.id === editingClock.technicianId)}
          services={catalog.services.filter((item) => item.active || item.id === editingClock.serviceId)}
          onClose={() => setEditingClock(null)}
          onDone={() => {
            setEditingClock(null)
            load()
          }}
        />
      )}
      {editingExpense && (
        <ExpenseSheet
          day={editingExpense.occurredOn}
          expense={editingExpense}
          onClose={() => setEditingExpense(null)}
          onDone={() => {
            setEditingExpense(null)
            load()
          }}
        />
      )}
    </>
  )
}

function ClockSheet({
  day,
  clock,
  technicians,
  services,
  onClose,
  onDone,
}: {
  day: string
  clock?: Clock
  technicians: Technician[]
  services: Service[]
  onClose: () => void
  onDone: () => void
}) {
  const [occurredOn, setOccurredOn] = useState(clock?.occurredOn || day)
  const [source, setSource] = useState(clock?.source || "meituan")
  const [technicianId, setTechnicianId] = useState(clock?.technicianId || 0)
  const [serviceId, setServiceId] = useState(clock?.serviceId || 0)
  const [amount, setAmount] = useState(clock ? String(clock.amountCents / 100) : "")
  const [note, setNote] = useState(clock?.note || "")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  function chooseService(item: Service) {
    setServiceId(item.id)
    if (!clock) setAmount(String(item.priceCents / 100))
  }

  function save() {
    setPending(true)
    const body = { occurredOn, technicianId, serviceId, amount, source, note }
    const path = clock ? `/api/clocks/${clock.id}` : "/api/clocks"
    api(path, { method: clock ? "PATCH" : "POST", body })
      .then(() => onDone())
      .catch((err: Error) => {
        setError(err.message)
        setPending(false)
      })
  }

  function remove() {
    if (!clock) return
    setPending(true)
    api(`/api/clocks/${clock.id}`, { method: "DELETE" })
      .then(() => onDone())
      .catch((err: Error) => {
        setError(err.message)
        setPending(false)
      })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sheet-clock" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>{clock ? "改这笔上钟" : "记上钟"}</h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <span className="sheet-label">哪一天</span>
        <input className="field" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        <span className="sheet-label">来源</span>
        <div className="chips">
          {Object.entries(SOURCE).map(([key, label]) => (
            <button key={key} className={source === key ? "chip on" : "chip"} onClick={() => setSource(key)}>
              {label}
            </button>
          ))}
        </div>
        <span className="sheet-label">技师</span>
        <div className="chips">
          {technicians.map((person) => (
            <button
              key={person.id}
              className={person.id === technicianId ? "chip on" : "chip"}
              onClick={() => setTechnicianId(person.id)}
            >
              {person.name}
            </button>
          ))}
        </div>
        <span className="sheet-label">项目</span>
        <div className="choice-scroll">
          {[...services].sort((a, b) => b.priceCents - a.priceCents || a.id - b.id).map((item) => (
            <button
              key={item.id}
              className={item.id === serviceId ? "choice on" : "choice"}
              onClick={() => chooseService(item)}
            >
              {item.name}
              <small>参考价 {yuan(item.priceCents)}</small>
            </button>
          ))}
        </div>
        <div className="sheet-foot">
          <span className="sheet-label">这笔收入</span>
          <input className="field" inputMode="decimal" value={amount} placeholder="到手金额" onChange={(event) => setAmount(event.target.value)} />
          <input className="field" value={note} placeholder="备注，例如美团到手" onChange={(event) => setNote(event.target.value)} />
          <button className="primary" disabled={pending || !technicianId || !serviceId || !occurredOn || amount === ""} onClick={save}>
            保存
          </button>
          {clock && (
            <button className="textish danger" disabled={pending} onClick={remove}>
              删除这笔
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function ExpenseSheet({
  day,
  expense,
  onClose,
  onDone,
}: {
  day: string
  expense?: Expense
  onClose: () => void
  onDone: () => void
}) {
  const [occurredOn, setOccurredOn] = useState(expense?.occurredOn || day)
  const [category, setCategory] = useState(expense?.category || "brush")
  const [amount, setAmount] = useState(expense ? String(expense.amountCents / 100) : "")
  const [note, setNote] = useState(expense?.note || "")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)

  function save() {
    setPending(true)
    const body = { occurredOn, category, amount, note }
    const path = expense ? `/api/expenses/${expense.id}` : "/api/expenses"
    api(path, { method: expense ? "PATCH" : "POST", body })
      .then(() => onDone())
      .catch((err: Error) => {
        setError(err.message)
        setPending(false)
      })
  }

  function remove() {
    if (!expense) return
    setPending(true)
    api(`/api/expenses/${expense.id}`, { method: "DELETE" })
      .then(() => onDone())
      .catch((err: Error) => {
        setError(err.message)
        setPending(false)
      })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <h2>{expense ? "改这笔支出" : "记支出"}</h2>
          <button className="textish" onClick={onClose}>
            关闭
          </button>
        </div>
        {error && <div className="error">{error}</div>}
        <span className="sheet-label">哪一天</span>
        <input className="field" type="date" value={occurredOn} onChange={(event) => setOccurredOn(event.target.value)} />
        <span className="sheet-label">类型</span>
        <div className="chips">
          {Object.entries(CATEGORY).map(([key, label]) => (
            <button key={key} className={category === key ? "chip on" : "chip"} onClick={() => setCategory(key)}>
              {label}
            </button>
          ))}
        </div>
        <span className="sheet-label">金额</span>
        <input className="field" inputMode="decimal" value={amount} placeholder="支出多少" onChange={(event) => setAmount(event.target.value)} />
        <input className="field" value={note} placeholder="备注，例如美团刷单、12月房租" onChange={(event) => setNote(event.target.value)} />
        <button className="primary" disabled={pending || !occurredOn || !amount} onClick={save}>
          保存
        </button>
        {expense && (
          <button className="textish danger" disabled={pending} onClick={remove}>
            删除这笔
          </button>
        )}
      </div>
    </div>
  )
}
