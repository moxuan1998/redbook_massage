import { createContext, useContext, useEffect, useMemo, useState } from "react"

import { api, setToken } from "./api"
import type { User } from "./types"

type AuthValue = {
  user: User | null
  shopName: string
  ready: boolean
  login: (username: string, pin: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error("auth")
  return value
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [shopName, setShopName] = useState("林间按摩")
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let gone = false
    const onLost = () => setUser(null)
    window.addEventListener("mb-unauthorized", onLost)
    if (localStorage.getItem("mb_shop_token")) {
      api<{ user: User; shopName: string }>("/api/me")
        .then((data) => {
          if (gone) return
          setUser(data.user)
          setShopName(data.shopName)
        })
        .catch(() => {
          if (!gone) setUser(null)
        })
        .finally(() => {
          if (!gone) setReady(true)
        })
    } else {
      setReady(true)
    }
    return () => {
      gone = true
      window.removeEventListener("mb-unauthorized", onLost)
    }
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      user,
      shopName,
      ready,
      async login(username, pin) {
        const data = await api<{ token: string; user: User; shopName: string }>("/api/auth/login", {
          method: "POST",
          body: { username, pin },
        })
        setToken(data.token)
        setUser(data.user)
        setShopName(data.shopName)
      },
      logout() {
        setToken("")
        setUser(null)
      },
    }),
    [user, shopName, ready],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
