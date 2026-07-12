import { Hono } from "hono"
import { buscarLivro, buscarPorTitulo } from "../lookup.ts"

export const lookupRoutes = new Hono()

lookupRoutes.get("/titulo", async (c) => {
  const q = c.req.query("q")?.trim()
  if (!q) return c.json({ erro: "parâmetro q é obrigatório" }, 400)
  const candidatos = await buscarPorTitulo(q)
  return c.json({ candidatos })
})

lookupRoutes.get("/:isbn", async (c) => {
  const isbn = c.req.param("isbn")
  const resultado = await buscarLivro(isbn)
  return c.json(resultado)
})
