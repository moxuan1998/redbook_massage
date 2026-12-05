import { createApp } from "../../../server/src/app"
import { getDb } from "../../../server/src/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function handle(request: Request) {
  const db = await getDb()
  const response = await createApp(db).fetch(request)
  const headers = new Headers(response.headers)
  headers.set("cache-control", "no-store")
  return new Response(response.body, { status: response.status, headers })
}

export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
