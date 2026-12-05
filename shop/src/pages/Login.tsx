import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

import { api } from "../api"
import { ROLE } from "../format"
import { useAuth } from "../auth"
import type { Role } from "../types"

type Staff = { id: number; username: string; name: string; role: Role }

export function LoginPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [staff, setStaff] = useState<Staff[]>([])
  const [username, setUsername] = useState("chen")
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (auth.user) navigate(auth.user.role === "tech" ? "/mine" : "/rooms", { replace: true })
  }, [auth.user, navigate])

  useEffect(() => {
    api<{ staff: Staff[] }>("/api/auth/staff").then((data) => setStaff(data.staff))
  }, [])

  async function submit(nextPin: string) {
    setError("")
    try {
      await auth.login(username, nextPin)
    } catch (err) {
      setPin("")
      setError(err instanceof Error ? err.message : "口令不对")
    }
  }

  function press(key: string) {
    if (key === "c") {
      setPin("")
      return
    }
    if (key === "b") {
      setPin((value) => value.slice(0, -1))
      return
    }
    const next = (pin + key).slice(0, 4)
    setPin(next)
    if (next.length === 4) void submit(next)
  }

  return (
    <div className="screen login">
      <p className="eyebrow">店内记账</p>
      <h1>{auth.shopName}</h1>
      <div className="people">
        {staff.map((person) => (
          <button
            key={person.id}
            className={person.username === username ? "person on" : "person"}
            onClick={() => {
              setUsername(person.username)
              setPin("")
              setError("")
            }}
          >
            {person.name}
            <small>{ROLE[person.role]}</small>
          </button>
        ))}
      </div>
      <div className="dots" aria-label="口令">
        {[0, 1, 2, 3].map((index) => (
          <i key={index} className={pin.length > index ? "fill" : ""} />
        ))}
      </div>
      {error && <div className="error">{error}</div>}
      <div className="keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "c", "0", "b"].map((key) => (
          <button key={key} className="key" onClick={() => press(key)}>
            {key === "c" ? "清空" : key === "b" ? "删除" : key}
          </button>
        ))}
      </div>
      <details className="hint">
        <summary>演示口令</summary>
        <p>林姐 0000，小陈 1111，阿强 2222，阿美 3333，小周 4444，大海 5555。</p>
      </details>
    </div>
  )
}
