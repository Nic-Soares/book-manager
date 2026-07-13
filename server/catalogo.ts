import { DatabaseSync } from "node:sqlite"
import type { SQLInputValue } from "node:sqlite"

type Params = Record<string, SQLInputValue>

/**
 * Mesmos campos de `Edicao` (server/db.ts), sem importar de lá — este
 * módulo é uma dependência de mão única: db.ts chama pra cá (ver
 * `registrarNoCatalogo`), catalogo.ts nunca importa de db.ts.
 */
export interface EdicaoCatalogavel {
  id: string
  tipo: "livro" | "manga" | "hq"
  isbn: string | null
  titulo: string
  subtitulo: string | null
  autores: string[]
  editora: string | null
  ano_publicacao: number | null
  paginas: number | null
  idioma: string | null
  categorias: string[]
  capa_path: string | null
  variante_capa: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

interface CatalogoRow {
  id: string
  tipo: string
  isbn: string | null
  titulo: string
  subtitulo: string | null
  autores: string
  editora: string | null
  ano_publicacao: number | null
  paginas: number | null
  idioma: string | null
  categorias: string
  capa_path: string | null
  variante_capa: string | null
  fonte: string | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

const CATALOGO_DB_PATH = Deno.env.get("CATALOGO_DB_PATH") ??
  new URL("../catalogo.db", import.meta.url).pathname

const db = new DatabaseSync(CATALOGO_DB_PATH)

db.exec("PRAGMA journal_mode = WAL")

db.exec(`
  CREATE TABLE IF NOT EXISTS catalogo (
    id TEXT PRIMARY KEY,
    tipo TEXT NOT NULL DEFAULT 'livro',
    isbn TEXT,
    titulo TEXT NOT NULL,
    subtitulo TEXT,
    autores TEXT NOT NULL DEFAULT '[]',
    editora TEXT,
    ano_publicacao INTEGER,
    paginas INTEGER,
    idioma TEXT,
    categorias TEXT NOT NULL DEFAULT '[]',
    capa_path TEXT,
    variante_capa TEXT,
    fonte TEXT,
    external_id TEXT,
    serie TEXT,
    volume TEXT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE INDEX IF NOT EXISTS idx_catalogo_isbn ON catalogo(isbn);
  CREATE INDEX IF NOT EXISTS idx_catalogo_titulo ON catalogo(titulo);
`)

function linhaParaEdicao(row: CatalogoRow): EdicaoCatalogavel {
  return {
    id: row.id,
    tipo: row.tipo as EdicaoCatalogavel["tipo"],
    isbn: row.isbn,
    titulo: row.titulo,
    subtitulo: row.subtitulo,
    autores: JSON.parse(row.autores),
    editora: row.editora,
    ano_publicacao: row.ano_publicacao,
    paginas: row.paginas,
    idioma: row.idioma,
    categorias: JSON.parse(row.categorias),
    capa_path: row.capa_path,
    variante_capa: row.variante_capa,
    fonte: row.fonte as EdicaoCatalogavel["fonte"],
    external_id: row.external_id,
    serie: row.serie,
    volume: row.volume,
    criado_em: row.criado_em,
  }
}

/**
 * Grava (ou atualiza) uma edição no banco de consulta. Chamada tanto
 * quando uma edição *nova* nasce no banco principal quanto quando uma
 * edição existente é reaproveitada e corrigida (ver `inserirLivro` e
 * `atualizarEdicaoReaproveitada` em server/db.ts) — sem o upsert, uma
 * correção feita ao reaproveitar (ex.: preencher um volume que faltava)
 * ficava só no banco principal e nunca chegava aqui, já que o id já
 * existia e `INSERT OR IGNORE` não sobrescrevia nada.
 *
 * A regra de exclusão continua assimétrica: nada aqui é acionado por uma
 * exclusão no banco principal, então o catálogo só é tocado quando a
 * edição ainda existe lá — nunca por causa de ter sido removida.
 */
export function registrarNoCatalogo(
  edicao: Omit<EdicaoCatalogavel, "criado_em">,
): void {
  // node:sqlite rejeita bind de undefined (mesma razão de paraInsercao em
  // db.ts) — campos omitidos no cadastro chegam aqui como undefined, não
  // null, então sanitiza antes de gravar.
  const params: Params = {
    id: edicao.id,
    tipo: edicao.tipo,
    isbn: edicao.isbn ?? null,
    titulo: edicao.titulo,
    subtitulo: edicao.subtitulo ?? null,
    autores: JSON.stringify(edicao.autores ?? []),
    editora: edicao.editora ?? null,
    ano_publicacao: edicao.ano_publicacao ?? null,
    paginas: edicao.paginas ?? null,
    idioma: edicao.idioma ?? null,
    categorias: JSON.stringify(edicao.categorias ?? []),
    capa_path: edicao.capa_path ?? null,
    variante_capa: edicao.variante_capa ?? null,
    fonte: edicao.fonte ?? null,
    external_id: edicao.external_id ?? null,
    serie: edicao.serie ?? null,
    volume: edicao.volume ?? null,
  }

  db.prepare(`
    INSERT INTO catalogo (
      id, tipo, isbn, titulo, subtitulo, autores, editora, ano_publicacao,
      paginas, idioma, categorias, capa_path, variante_capa, fonte,
      external_id, serie, volume
    ) VALUES (
      :id, :tipo, :isbn, :titulo, :subtitulo, :autores, :editora,
      :ano_publicacao, :paginas, :idioma, :categorias, :capa_path,
      :variante_capa, :fonte, :external_id, :serie, :volume
    )
    ON CONFLICT(id) DO UPDATE SET
      tipo = excluded.tipo,
      isbn = excluded.isbn,
      titulo = excluded.titulo,
      subtitulo = excluded.subtitulo,
      autores = excluded.autores,
      editora = excluded.editora,
      ano_publicacao = excluded.ano_publicacao,
      paginas = excluded.paginas,
      idioma = excluded.idioma,
      categorias = excluded.categorias,
      capa_path = excluded.capa_path,
      variante_capa = excluded.variante_capa,
      fonte = excluded.fonte,
      external_id = excluded.external_id,
      serie = excluded.serie,
      volume = excluded.volume
  `).run(params)
}

export function buscarNoCatalogoPorIsbn(
  isbn: string,
): EdicaoCatalogavel | null {
  const row = db.prepare("SELECT * FROM catalogo WHERE isbn = ? LIMIT 1").get(
    isbn,
  ) as CatalogoRow | undefined
  return row ? linhaParaEdicao(row) : null
}

export function buscarNoCatalogoPorTitulo(titulo: string): EdicaoCatalogavel[] {
  const rows = db.prepare(
    "SELECT * FROM catalogo WHERE titulo LIKE ? ORDER BY criado_em DESC LIMIT 6",
  ).all(`%${titulo}%`) as unknown as CatalogoRow[]
  return rows.map(linhaParaEdicao)
}
