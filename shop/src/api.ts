const TOKEN_KEY = "mb_shop_token"

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ""
}

export function setToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" }
  const token = getToken()
  if (token) headers.authorization = `Bearer ${token}`
  const res = await fetch(path, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (res.status === 401 && token && !path.startsWith("/api/auth/login")) {
    setToken("")
    window.dispatchEvent(new Event("mb-unauthorized"))
  }
  if (!res.ok) throw new ApiError(res.status, data.error || "请求失败")
  return data as T
}
