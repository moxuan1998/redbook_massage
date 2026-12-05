import { mkdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { serve } from "@hono/node-server"

import { createApp } from "./app.js"
import { ensureMenu, ensureStaff, openDatabase, seed } from "./db.js"

const port = Number(process.env.PORT || 8787)
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data")
mkdirSync(dataDir, { recursive: true })
const db = openDatabase(path.join(dataDir, "shop.db"))
const count = db.prepare(`SELECT COUNT(*) AS n FROM technicians`).get() as { n: number }
if (Number(count.n) === 0) seed(db)
else {
  ensureStaff(db)
  ensureMenu(db)
}

const app = createApp(db)
serve({ fetch: app.fetch, port }, () => {
  console.log(`massage books api http://127.0.0.1:${port}`)
})
