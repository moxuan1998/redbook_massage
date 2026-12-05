import { addDays, dayLabel, shanghaiToday, shiftMonth, weekEnd, weekStart } from "./format"

export type Period = "day" | "week" | "month" | "year"

function withYear(day: string, year: number) {
  const month = Number(day.slice(5, 7))
  const date = Number(day.slice(8, 10))
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${day.slice(5, 7)}-${String(Math.min(date, last)).padStart(2, "0")}`
}

function yearOptions(selected: string) {
  const now = Number(shanghaiToday().slice(0, 4))
  const chosen = Number(selected)
  const start = Math.min(now - 5, chosen)
  const end = Math.max(now + 1, chosen)
  const years: number[] = []
  for (let year = end; year >= start; year -= 1) years.push(year)
  return years
}

export function PeriodPager({
  period,
  day,
  onDay,
}: {
  period: Period
  day: string
  onDay: (next: string) => void
}) {
  function shift(delta: number) {
    if (period === "day") onDay(addDays(day, delta))
    else if (period === "week") onDay(addDays(day, delta * 7))
    else if (period === "month") onDay(shiftMonth(day, delta))
    else onDay(withYear(day, Number(day.slice(0, 4)) + delta))
  }

  return (
    <div className="pager">
      <button onClick={() => shift(-1)}>上一段</button>
      {period === "year" ? (
        <select
          className="pager-field"
          aria-label="选择年份"
          value={day.slice(0, 4)}
          onChange={(event) => onDay(withYear(day, Number(event.target.value)))}
        >
          {yearOptions(day.slice(0, 4)).map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      ) : period === "week" ? (
        <label className="pager-pick">
          <span>
            {dayLabel(weekStart(day))}–{dayLabel(weekEnd(day))}
          </span>
          <input
            type="date"
            aria-label="选择这一周里的一天"
            value={day}
            onChange={(event) => event.target.value && onDay(event.target.value)}
          />
        </label>
      ) : (
        <input
          className="pager-field"
          aria-label={period === "month" ? "选择月份" : "选择日期"}
          type={period === "month" ? "month" : "date"}
          value={period === "month" ? day.slice(0, 7) : day}
          onChange={(event) => {
            const value = event.target.value
            if (!value) return
            onDay(period === "month" ? `${value}-01` : value)
          }}
        />
      )}
      <button onClick={() => shift(1)}>下一段</button>
    </div>
  )
}
