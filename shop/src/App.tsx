import { BrowserRouter, NavLink, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom"

import { AuthProvider, useAuth } from "./auth"
import { AppointmentsPage } from "./pages/Appointments"
import { ExpensePage } from "./pages/Expense"
import { LoginPage } from "./pages/Login"
import { MinePage } from "./pages/Mine"
import { OrderPage } from "./pages/Order"
import { RoomsPage } from "./pages/Rooms"
import { TodayPage } from "./pages/Today"

function Tabs() {
  const { user } = useAuth()
  if (!user) return null
  const items =
    user.role === "tech"
      ? [{ to: "/mine", label: "我的提成" }]
      : [
          { to: "/rooms", label: "房间" },
          { to: "/appointments", label: "预约" },
          { to: "/today", label: "今日" },
          { to: "/expense", label: "开支" },
          { to: "/mine", label: "我的" },
        ]
  return (
    <nav className="tabs" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} className={({ isActive }) => (isActive ? "active" : "")}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

function Floor() {
  const { user, ready } = useAuth()
  const location = useLocation()
  if (!ready) return <div className="loading">正在打开账本</div>
  if (!user) return <Navigate to="/login" replace />
  if (user.role === "tech" && location.pathname !== "/mine") return <Navigate to="/mine" replace />
  return (
    <div className="screen">
      <Outlet />
      <Tabs />
    </div>
  )
}

export function App() {
  return (
    <div className="app-frame">
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<Floor />}>
              <Route path="/" element={<Navigate to="/rooms" replace />} />
              <Route path="/rooms" element={<RoomsPage />} />
              <Route path="/appointments" element={<AppointmentsPage />} />
              <Route path="/orders/:id" element={<OrderPage />} />
              <Route path="/today" element={<TodayPage />} />
              <Route path="/expense" element={<ExpensePage />} />
              <Route path="/mine" element={<MinePage />} />
              <Route path="*" element={<Navigate to="/rooms" replace />} />
            </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </div>
  )
}
