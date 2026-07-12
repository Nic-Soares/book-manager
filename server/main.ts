import { Hono } from "hono"
import { serveStatic } from "hono/deno"
import { itensRoutes } from "./routes/livros.ts"
import { lookupRoutes } from "./routes/lookup.ts"
import { configRoutes } from "./routes/config.ts"
import { exportRoutes } from "./routes/export.ts"
import { importRoutes } from "./routes/import.ts"

const app = new Hono()

app.route("/api/itens", itensRoutes)
app.route("/api/livros", itensRoutes) // compatibilidade com clientes antigos
app.route("/api/lookup", lookupRoutes)
app.route("/api/config", configRoutes)
app.route("/api/export", exportRoutes)
app.route("/api/import", importRoutes)

app.use("/capas/*", serveStatic({ root: "./" }))
app.use("/*", serveStatic({ root: "./client/dist" }))
app.get("*", serveStatic({ path: "./client/dist/index.html" }))

const PORT = Number(Deno.env.get("PORT") ?? 8000)

console.log(`Estante rodando em http://localhost:${PORT}`)
Deno.serve({ port: PORT }, app.fetch)
