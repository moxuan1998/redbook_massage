import { BrowserRouter, NavLink, Route, Routes } from "react-router-dom"

import { BookPage } from "./pages/Book"
import { SettingsPage } from "./pages/Settings"
import { StaffPage } from "./pages/Staff"

function Tabs() {
  return (
    <nav className="tabs">
      <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
        账本
      </NavLink>
      <NavLink to="/staff" className={({ isActive }) => (isActive ? "active" : "")}>
        技师
      </NavLink>
      <NavLink to="/settings" className={({ isActive }) => (isActive ? "active" : "")}>
        设置
      </NavLink>
    </nav>
  )
}

export function App() {
  return (
    <div className="app-frame">
      <BrowserRouter>
        <div className="screen">
          <Routes>
            <Route path="/" element={<BookPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
          <Tabs />
        </div>
      </BrowserRouter>
    </div>
  )
}
