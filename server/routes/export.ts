import { Hono } from "hono"
import * as XLSX from "npm:xlsx@^0.18"
import { listarTodosLivros, type Livro } from "../db.ts"
import { COLUNAS_EXPORTAVEIS, type ColunaExportavel } from "../colunas.ts"

export const exportRoutes = new Hono()

function valorColuna(livro: Livro, coluna: ColunaExportavel): string {
  const v = livro[coluna]
  if (v === null || v === undefined) return ""
  if (Array.isArray(v)) return v.join("; ")
  return String(v)
}

function celulaCsv(valor: string): string {
  if (/[",\n\r]/.test(valor)) {
    return `"${valor.replace(/"/g, '""')}"`
  }
  return valor
}

function paraCsv(linhas: string[][]): string {
  return linhas.map((linha) => linha.map(celulaCsv).join(",")).join("\r\n")
}

exportRoutes.get("/", (c) => {
  const formato = c.req.query("formato") ?? "csv"
  const colunasParam = c.req.query("colunas")
  const colunas = (
    colunasParam ? colunasParam.split(",") : [...COLUNAS_EXPORTAVEIS]
  ).filter((col): col is ColunaExportavel =>
    (COLUNAS_EXPORTAVEIS as readonly string[]).includes(col)
  )

  if (colunas.length === 0) {
    return c.json({ erro: "nenhuma coluna válida selecionada" }, 400)
  }

  const livros = listarTodosLivros()
  const linhas = livros.map((l) => colunas.map((col) => valorColuna(l, col)))
  const dataHoje = new Date().toISOString().slice(0, 10)

  if (formato === "xlsx") {
    const wb = XLSX.utils.book_new()
    const ws = XLSX.utils.aoa_to_sheet([colunas, ...linhas])
    XLSX.utils.book_append_sheet(wb, ws, "Acervo")
    const buffer = XLSX.write(wb, {
      type: "buffer",
      bookType: "xlsx",
    }) as Uint8Array
    return c.body(buffer.slice().buffer as ArrayBuffer, 200, {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="estante-${dataHoje}.xlsx"`,
    })
  }

  const csv = "﻿" + paraCsv([colunas, ...linhas])
  c.header("Content-Type", "text/csv; charset=utf-8")
  c.header(
    "Content-Disposition",
    `attachment; filename="estante-${dataHoje}.csv"`,
  )
  return c.body(csv)
})
