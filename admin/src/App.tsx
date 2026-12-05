import { createContext, useContext, useEffect, useState } from "react"
import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes, useNavigate } from "react-router-dom"

import { api, getToken, setToken } from "./api"
import { BooksPage } from "./pages/Books"
import { CatalogPage } from "./pages/Catalog"
import { OverviewPage } from "./pages/Overview"
import type { User } from "./types"

const BossContext = createContext(false)
export function useBoss() {
  return useContext(BossContext)
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Shell />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/books" element={<BooksPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState("lin")
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")

  return (
    <div className="login-card">
      <p className="hint">后台</p>
      <h1>林间按摩</h1>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          api<{ token: string; user: User }>("/api/auth/login", {
            method: "POST",
            body: { username, pin },
          })
            .then((data) => {
              if (data.user.role === "tech") {
                setError("技师请用店内端看自己的提成")
                return
              }
              setToken(data.token)
              navigate("/")
            })
            .catch((err: Error) => setError(err.message))
        }}
      >
        <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="登录名" />
        <input value={pin} onChange={(event) => setPin(event.target.value)} placeholder="4 位口令" inputMode="numeric" />
        {error && <div className="error">{error}</div>}
        <button className="btn primary" type="submit">
          进入后台
        </button>
        <p className="hint">老板林姐，登录名 lin，口令 0000。前台小陈 chen / 1111，可以看账，不能改价目。</p>
      </form>
    </div>
  )
}

function Shell() {
  const navigate = useNavigate()
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!getToken()) {
      setReady(true)
      return
    }
    api<{ user: User }>("/api/me")
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setReady(true))
    const onLost = () => {
      setUser(null)
      navigate("/login")
    }
    window.addEventListener("mb-unauthorized", onLost)
    return () => window.removeEventListener("mb-unauthorized", onLost)
  }, [navigate])

  if (!ready) return <p className="lede">正在打开后台</p>
  if (!user || user.role === "tech") return <Navigate to="/login" replace />

  return (
    <BossContext.Provider value={user.role === "boss"}>
      <div className="shell">
        <aside className="side">
          <div className="brand">
            <small>店务后台</small>
            林间按摩
          </div>
          <nav>
            <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
              月账
            </NavLink>
            <NavLink to="/books" className={({ isActive }) => (isActive ? "active" : "")}>
              账单
            </NavLink>
            <NavLink to="/catalog" className={({ isActive }) => (isActive ? "active" : "")}>
              价目和人员
            </NavLink>
          </nav>
          <button
            onClick={() => {
              setToken("")
              navigate("/login")
            }}
          >
            {user.name} · 退出
          </button>
        </aside>
        <main className="main">
          <Outlet />
        </main>
      </div>
    </BossContext.Provider>
  )
}
