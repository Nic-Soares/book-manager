import { Hono } from "hono"
import { definirConfig, obterConfig } from "../db.ts"

export const configRoutes = new Hono()

configRoutes.get("/:chave", (c) => {
  const chave = c.req.param("chave")
  return c.json({ chave, valor: obterConfig(chave) })
})

configRoutes.put("/:chave", async (c) => {
  const chave = c.req.param("chave")
  const body = await c.req.json().catch(() => null)
  if (!body || typeof body.valor !== "string") {
    return c.json({ erro: "valor deve ser uma string" }, 400)
  }
  definirConfig(chave, body.valor)
  return c.body(null, 204)
})
