import { DatabaseSync } from "node:sqlite"
import type { SQLInputValue } from "node:sqlite"

type Params = Record<string, SQLInputValue>

export interface Livro {
  id: number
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
  preco: number
  quantidade: number
  estado_conservacao: string
  localizacao: string | null
  observacoes: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

export type NovoLivro = Omit<Livro, "id" | "criado_em">

interface LivroRow {
  id: number
  tipo: "livro" | "manga" | "hq"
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
  preco: number
  quantidade: number
  estado_conservacao: string
  localizacao: string | null
  observacoes: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

const DB_PATH = Deno.env.get("ESTANTE_DB_PATH") ??
  new URL("../estante.db", import.meta.url).pathname

export const db = new DatabaseSync(DB_PATH)

db.exec("PRAGMA journal_mode = WAL")
db.exec("PRAGMA foreign_keys = ON")

db.exec(`
  CREATE TABLE IF NOT EXISTS livros (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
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
    preco REAL NOT NULL DEFAULT 0,
    quantidade INTEGER NOT NULL DEFAULT 1,
    estado_conservacao TEXT NOT NULL DEFAULT 'Bom',
    localizacao TEXT,
    observacoes TEXT,
    fonte TEXT,
    external_id TEXT,
    serie TEXT,
    volume TEXT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE INDEX IF NOT EXISTS idx_livros_isbn ON livros(isbn);
  CREATE INDEX IF NOT EXISTS idx_livros_titulo ON livros(titulo);
  CREATE INDEX IF NOT EXISTS idx_livros_criado_em ON livros(criado_em);

  CREATE TABLE IF NOT EXISTS lookup_cache (
    isbn TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS config (
    chave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
  );
`)

// Migração: bancos criados antes do suporte a livros sem ISBN (busca por
// título/mangá) tinham a coluna `isbn` como NOT NULL. SQLite não permite
// alterar essa constraint in-place, então recriamos a tabela quando detectada.
const colunaIsbn = (
  db.prepare("PRAGMA table_info(livros)").all() as {
    name: string
    notnull: number
  }[]
).find((c) => c.name === "isbn")

if (colunaIsbn?.notnull === 1) {
  db.exec(`
    ALTER TABLE livros RENAME TO livros_migracao_isbn;
    CREATE TABLE livros (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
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
      preco REAL NOT NULL DEFAULT 0,
      quantidade INTEGER NOT NULL DEFAULT 1,
      estado_conservacao TEXT NOT NULL DEFAULT 'Bom',
      localizacao TEXT,
      observacoes TEXT,
      criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    INSERT INTO livros SELECT * FROM livros_migracao_isbn;
    DROP TABLE livros_migracao_isbn;
    CREATE INDEX IF NOT EXISTS idx_livros_isbn ON livros(isbn);
    CREATE INDEX IF NOT EXISTS idx_livros_titulo ON livros(titulo);
    CREATE INDEX IF NOT EXISTS idx_livros_criado_em ON livros(criado_em);
  `)
}

// Campos adicionados depois do primeiro lançamento. ADD COLUMN é seguro para
// bancos já existentes e preserva todos os itens previamente cadastrados.
for (const [nome, definicao] of [
  ["tipo", "TEXT NOT NULL DEFAULT 'livro'"],
  ["fonte", "TEXT"],
  ["external_id", "TEXT"],
  ["serie", "TEXT"],
  ["volume", "TEXT"],
] as const) {
  const existe = (db.prepare("PRAGMA table_info(livros)").all() as { name: string }[])
    .some((coluna) => coluna.name === nome)
  if (!existe) db.exec(`ALTER TABLE livros ADD COLUMN ${nome} ${definicao}`)
}

function rowToLivro(row: LivroRow): Livro {
  return {
    ...row,
    autores: JSON.parse(row.autores),
    categorias: JSON.parse(row.categorias),
  }
}

const CAMPOS_INSERT = [
  "tipo",
  "isbn",
  "titulo",
  "subtitulo",
  "autores",
  "editora",
  "ano_publicacao",
  "paginas",
  "idioma",
  "categorias",
  "capa_path",
  "preco",
  "quantidade",
  "estado_conservacao",
  "localizacao",
  "observacoes",
  "fonte",
  "external_id",
  "serie",
  "volume",
] as const

function toRowParams(
  livro: Partial<NovoLivro>,
): Record<string, SQLInputValue | undefined> {
  return {
    tipo: livro.tipo,
    isbn: livro.isbn,
    titulo: livro.titulo,
    subtitulo: livro.subtitulo ?? null,
    autores: livro.autores !== undefined
      ? JSON.stringify(livro.autores)
      : undefined,
    editora: livro.editora ?? null,
    ano_publicacao: livro.ano_publicacao ?? null,
    paginas: livro.paginas ?? null,
    idioma: livro.idioma ?? null,
    categorias: livro.categorias !== undefined
      ? JSON.stringify(livro.categorias)
      : undefined,
    capa_path: livro.capa_path ?? null,
    preco: livro.preco,
    quantidade: livro.quantidade,
    estado_conservacao: livro.estado_conservacao,
    localizacao: livro.localizacao ?? null,
    observacoes: livro.observacoes ?? null,
    fonte: livro.fonte ?? null,
    external_id: livro.external_id ?? null,
    serie: livro.serie ?? null,
    volume: livro.volume ?? null,
  }
}

export function inserirLivro(livro: NovoLivro): Livro {
  const params = toRowParams(livro) as Params
  const stmt = db.prepare(`
    INSERT INTO livros (${CAMPOS_INSERT.join(", ")})
    VALUES (${CAMPOS_INSERT.map((c) => `:${c}`).join(", ")})
  `)
  const info = stmt.run(params)
  return obterLivro(Number(info.lastInsertRowid))!
}

export function obterLivro(id: number): Livro | null {
  const row = db.prepare("SELECT * FROM livros WHERE id = ?").get(
    id,
  ) as unknown as LivroRow | undefined
  return row ? rowToLivro(row) : null
}

export function atualizarLivro(
  id: number,
  dados: Partial<NovoLivro>,
): Livro | null {
  const params = toRowParams(dados)
  const campos = Object.entries(params).filter((
    entry,
  ): entry is [string, SQLInputValue] => entry[1] !== undefined)
  if (campos.length === 0) return obterLivro(id)
  const set = campos.map(([k]) => `${k} = :${k}`).join(", ")
  const stmt = db.prepare(`UPDATE livros SET ${set} WHERE id = :id`)
  stmt.run({
    ...Object.fromEntries(campos),
    id,
  } as Params)
  return obterLivro(id)
}

export function excluirLivro(id: number): Livro | null {
  const livro = obterLivro(id)
  if (!livro) return null
  db.prepare("DELETE FROM livros WHERE id = ?").run(id)
  return livro
}

export function listarLivros(
  opts: { busca?: string; ordenar?: string; tipo?: string; limite?: number; deslocamento?: number } = {},
): { itens: Livro[]; total: number } {
  const clauses: string[] = []
  const params: Params = {}

  if (opts.busca) {
    clauses.push(
      "(isbn LIKE :busca OR titulo LIKE :busca OR autores LIKE :busca OR editora LIKE :busca)",
    )
    params.busca = `%${opts.busca}%`
  }

  if (opts.tipo) {
    clauses.push("tipo = :tipo")
    params.tipo = opts.tipo
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""

  const ordens: Record<string, string> = {
    titulo_asc: "titulo COLLATE NOCASE ASC",
    criado_em_desc: "criado_em DESC",
    preco_asc: "preco ASC",
    preco_desc: "preco DESC",
  }
  const orderBy = ordens[opts.ordenar ?? ""] ?? ordens.criado_em_desc

  const total = (db.prepare(`SELECT COUNT(*) AS total FROM livros ${where}`).get(params) as { total: number }).total
  const limite = Math.min(Math.max(opts.limite ?? 50, 1), 100)
  const deslocamento = Math.max(opts.deslocamento ?? 0, 0)
  const rows = db.prepare(`SELECT * FROM livros ${where} ORDER BY ${orderBy} LIMIT :limite OFFSET :deslocamento`)
    .all({ ...params, limite, deslocamento }) as unknown as LivroRow[]
  return { itens: rows.map(rowToLivro), total }
}

export function listarTodosLivros(): Livro[] {
  const rows = db.prepare("SELECT * FROM livros ORDER BY criado_em DESC").all() as unknown as LivroRow[]
  return rows.map(rowToLivro)
}

export function contarPorCapa(capaPath: string): number {
  return (db.prepare("SELECT COUNT(*) AS total FROM livros WHERE capa_path = ?").get(capaPath) as { total: number }).total
}

export function contarPorIsbn(
  isbn: string | null | undefined,
): { quantidade_existente: number; localizacoes: string[] } {
  if (!isbn) return { quantidade_existente: 0, localizacoes: [] }
  const rows = db.prepare(
    "SELECT quantidade, localizacao FROM livros WHERE isbn = ?",
  ).all(isbn) as { quantidade: number; localizacao: string | null }[]
  return {
    quantidade_existente: rows.reduce((acc, r) => acc + r.quantidade, 0),
    localizacoes: rows.map((r) => r.localizacao).filter((l): l is string =>
      !!l
    ),
  }
}

export function estatisticas(): { total_itens: number; total_livros: number; valor_total: number } {
  const row = db.prepare(
    "SELECT COALESCE(SUM(quantidade), 0) AS total, COALESCE(SUM(preco * quantidade), 0) AS valor FROM livros",
  ).get() as { total: number; valor: number }
  // total_livros fica como alias temporário para clientes anteriores.
  return { total_itens: row.total, total_livros: row.total, valor_total: row.valor }
}

export function obterCache(isbn: string): unknown | null {
  const row = db.prepare("SELECT payload FROM lookup_cache WHERE isbn = ?")
    .get(isbn) as { payload: string } | undefined
  return row ? JSON.parse(row.payload) : null
}

export function gravarCache(isbn: string, payload: unknown) {
  db.prepare(
    "INSERT INTO lookup_cache (isbn, payload) VALUES (:isbn, :payload) ON CONFLICT(isbn) DO UPDATE SET payload = :payload",
  ).run({ isbn, payload: JSON.stringify(payload) })
}

export function obterConfig(chave: string): string | null {
  const row = db.prepare("SELECT valor FROM config WHERE chave = ?").get(
    chave,
  ) as { valor: string } | undefined
  return row?.valor ?? null
}

export function definirConfig(chave: string, valor: string) {
  db.prepare(
    "INSERT INTO config (chave, valor) VALUES (:chave, :valor) ON CONFLICT(chave) DO UPDATE SET valor = :valor",
  ).run({ chave, valor })
}
