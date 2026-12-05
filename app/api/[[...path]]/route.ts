import { requireIdentity } from "../../../cursor/identity.js"
import { createApp } from "../../../server/src/app"
import { getDb, runInSpace } from "../../../server/src/db"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

async function handle(request: Request) {
  const identity = await requireIdentity(request)
  if (identity instanceof Response) return identity
  const db = await getDb()
  const response = await runInSpace(identity.stage, async () => createApp(db).fetch(request))
  const headers = new Headers(response.headers)
  headers.set("cache-control", "private, no-store")
  return new Response(response.body, { status: response.status, headers })
}

export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
