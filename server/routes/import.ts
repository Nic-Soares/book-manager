import { Hono } from "hono"
import { parse } from "@std/csv/parse"
import { importarLivro, type NovoLivro } from "../db.ts"

export const importRoutes = new Hono()

const ESTADOS_VALIDOS = ["Novo", "Como Novo", "Muito Bom", "Bom", "Aceitável"]

function linhaParaLivro(linha: Record<string, string>): NovoLivro | null {
  const isbn = linha.isbn?.trim() || null
  const titulo = linha.titulo?.trim()
  if (!titulo) return null

  const preco = Number.parseFloat(linha.preco)
  const quantidade = Number.parseInt(linha.quantidade, 10)
  const estado = ESTADOS_VALIDOS.includes(linha.estado_conservacao)
    ? linha.estado_conservacao
    : "Bom"

  return {
    tipo: linha.tipo === "manga" || linha.tipo === "hq" ? linha.tipo : "livro",
    isbn,
    titulo,
    subtitulo: linha.subtitulo?.trim() || null,
    autores: linha.autores
      ? linha.autores.split(";").map((a) => a.trim()).filter(Boolean)
      : [],
    editora: linha.editora?.trim() || null,
    ano_publicacao: linha.ano_publicacao
      ? Number.parseInt(linha.ano_publicacao, 10)
      : null,
    paginas: linha.paginas ? Number.parseInt(linha.paginas, 10) : null,
    idioma: linha.idioma?.trim() || null,
    categorias: linha.categorias
      ? linha.categorias.split(";").map((c) => c.trim()).filter(Boolean)
      : [],
    capa_path: linha.capa_path?.trim() || null,
    variante_capa: linha.variante_capa?.trim() || null,
    preco: Number.isFinite(preco) ? preco : 0,
    quantidade: Number.isInteger(quantidade) && quantidade > 0
      ? quantidade
      : 1,
    estado_conservacao: estado,
    observacoes: linha.observacoes?.trim() || null,
    fonte: linha.fonte === "google_books" || linha.fonte === "anilist" ? linha.fonte : "manual",
    external_id: linha.external_id?.trim() || null,
    serie: linha.serie?.trim() || null,
    volume: linha.volume?.trim() || null,
  }
}

importRoutes.post("/", async (c) => {
  const form = await c.req.formData().catch(() => null)
  const arquivo = form?.get("arquivo")
  if (!arquivo || !(arquivo instanceof File)) {
    return c.json({ erro: "arquivo CSV é obrigatório" }, 400)
  }

  const texto = await arquivo.text()
  let linhas: Record<string, string>[]
  try {
    linhas = parse(texto, { skipFirstRow: true }) as Record<string, string>[]
  } catch {
    return c.json({ erro: "CSV inválido" }, 400)
  }

  let importados = 0
  let criados = 0
  let atualizados = 0
  for (const linha of linhas) {
    const livro = linhaParaLivro(linha)
    if (livro) {
      const { criado } = importarLivro(livro)
      importados++
      if (criado) criados++
      else atualizados++
    }
  }

  return c.json({ importados, criados, atualizados })
})
