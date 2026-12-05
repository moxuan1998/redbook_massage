import { useEffect, useState } from "react"

import { api } from "../api"
import { SOURCE, dayLabel, monthEnd, monthLabel, monthStart, periodLabel, shanghaiToday, weekEnd, weekStart, yuan } from "../format"
import { PeriodPager, type Period } from "../PeriodPager"
import type { Books, Clock, Technician } from "../types"

function groupByMonth(clocks: Clock[]) {
  const map = new Map<string, Clock[]>()
  for (const clock of clocks) {
    const key = clock.occurredOn.slice(0, 7)
    const list = map.get(key) ?? []
    list.push(clock)
    map.set(key, list)
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1))
}

function rangeOf(period: Period, day: string) {
  if (period === "day") return { from: day, to: day }
  if (period === "week") return { from: weekStart(day), to: weekEnd(day) }
  if (period === "month") return { from: monthStart(day), to: monthEnd(day) }
  const year = day.slice(0, 4)
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

function byTime(clocks: Clock[]) {
  return [...clocks].sort((a, b) => {
    if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1
    return b.id - a.id
  })
}

function ClockLine({ clock }: { clock: Clock }) {
  return (
    <div className="clock-line">
      <span>
        {clock.serviceName}
        <small>
          {dayLabel(clock.occurredOn)} · 价格 {yuan(clock.amountCents)} · {SOURCE[clock.source] || clock.source}
          {clock.note ? ` · ${clock.note}` : ""}
        </small>
      </span>
      <strong>{yuan(clock.technicianCents)}</strong>
    </div>
  )
}

function TechBuckets({
  period,
  clocks,
  onOpenMonth,
}: {
  period: Period
  clocks: Clock[]
  onOpenMonth: (month: string) => void
}) {
  if (period === "year") {
    return (
      <>
        <div className="sub bucket-label">各月</div>
        {groupByMonth(clocks).map(([month, rows]) => (
          <div className="bucket" key={month}>
            <button className="bucket-head" onClick={() => onOpenMonth(month)}>
              <strong>{monthLabel(month)}</strong>
              <span>{yuan(rows.reduce((sum, clock) => sum + clock.technicianCents, 0))}</span>
            </button>
            <div className="sub">
              {rows.length} 钟 · 价格 {yuan(rows.reduce((sum, clock) => sum + clock.amountCents, 0))}
            </div>
          </div>
        ))}
      </>
    )
  }
  return (
    <>
      {byTime(clocks).map((clock) => (
        <ClockLine key={clock.id} clock={clock} />
      ))}
    </>
  )
}

export function StaffPage() {
  const [period, setPeriod] = useState<Period>("week")
  const [day, setDay] = useState(shanghaiToday())
  const [books, setBooks] = useState<Books | null>(null)
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [selected, setSelected] = useState("")
  const [error, setError] = useState("")
  const range = rangeOf(period, day)

  useEffect(() => {
    Promise.all([
      api<Books>(`/api/books?from=${range.from}&to=${range.to}`),
      api<{ technicians: Technician[] }>("/api/catalog"),
    ])
      .then(([nextBooks, catalog]) => {
        setBooks(nextBooks)
        setTechnicians(catalog.technicians)
        setError("")
      })
      .catch((err: Error) => setError(err.message))
  }, [range.from, range.to])

  const names = [
    ...technicians.map((person) => person.name),
    ...(books?.byTechnician.map((row) => row.name).filter((name) => !technicians.some((person) => person.name === name)) ?? []),
  ]
  const shown = (books?.byTechnician ?? []).filter((row) => selected === "" || row.name === selected)

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">技师上钟</p>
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
      <PeriodPager period={period} day={day} onDay={setDay} />
      {error && <div className="error">{error}</div>}
      <p className="formula">这里是技师拿到的一半。这笔钱不算店铺收入。</p>
      <div className="chips">
        <button className={selected === "" ? "chip on" : "chip"} onClick={() => setSelected("")}>
          全部
        </button>
        {names.map((name) => (
          <button key={name} className={selected === name ? "chip on" : "chip"} onClick={() => setSelected(name)}>
            {name}
          </button>
        ))}
      </div>
      {books && shown.length === 0 && (
        <div className="card empty">{selected ? `${selected}这段时间还没有上钟` : "这段时间还没有上钟"}</div>
      )}
      {shown.map((tech) => (
        <article className="card" key={tech.name}>
          <div className="line-top">
            <strong>{tech.name}</strong>
            <span>{yuan(tech.technicianCents)}</span>
          </div>
          <div className="sub">
            {tech.count} 钟 · 价格 {yuan(tech.feeCents)}
          </div>
          <TechBuckets
            period={period}
            clocks={(books?.clocks ?? []).filter((clock) => clock.technicianName === tech.name)}
            onOpenMonth={(month) => {
              setDay(`${month}-01`)
              setPeriod("month")
            }}
          />
        </article>
      ))}
    </>
  )
}
