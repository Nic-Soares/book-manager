import { DatabaseSync } from "node:sqlite"
import type { SQLInputValue } from "node:sqlite"
import { customAlphabet } from "nanoid"

type Params = Record<string, SQLInputValue>

// IDs de edição: alfabeto sem caracteres ambíguos (sem 0/O, 1/I/l), 12
// caracteres — colisão desprezível para um acervo pessoal, curto o
// suficiente pra aparecer em URL/CSV sem incomodar.
const gerarIdEdicao = customAlphabet(
  "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz",
  12,
)

export interface Edicao {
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

export type StatusItem = "disponivel" | "reservado" | "vendido"

export interface Item {
  id: number
  edicao_id: string
  preco: number
  quantidade: number
  estado_conservacao: string
  observacoes: string | null
  status: StatusItem
  vendido_em: string | null
  criado_em: string
}

/**
 * Shape "achatado" (edição + item numa linha só) mantido pelas funções
 * abaixo por compatibilidade com as rotas existentes, que ainda tratam
 * cadastro como uma operação única. `id` aqui é o id do item, não da
 * edição — é o que as rotas de editar/excluir/exportar já usam.
 */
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
  variante_capa: string | null
  preco: number
  quantidade: number
  estado_conservacao: string
  observacoes: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

export type NovoLivro = Omit<Livro, "id" | "criado_em">

interface LivroJoinRow {
  item_id: number
  edicao_id: string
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
  variante_capa: string | null
  preco: number
  quantidade: number
  estado_conservacao: string
  observacoes: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  item_criado_em: string
}

const DB_PATH = Deno.env.get("ESTANTE_DB_PATH") ??
  new URL("../estante.db", import.meta.url).pathname

export const db = new DatabaseSync(DB_PATH)

db.exec("PRAGMA journal_mode = WAL")
db.exec("PRAGMA foreign_keys = ON")

db.exec(`
  CREATE TABLE IF NOT EXISTS edicoes (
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

  CREATE INDEX IF NOT EXISTS idx_edicoes_isbn ON edicoes(isbn);
  CREATE INDEX IF NOT EXISTS idx_edicoes_titulo ON edicoes(titulo);

  CREATE TABLE IF NOT EXISTS itens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    edicao_id TEXT NOT NULL REFERENCES edicoes(id),
    preco REAL NOT NULL DEFAULT 0,
    quantidade INTEGER NOT NULL DEFAULT 1,
    estado_conservacao TEXT NOT NULL DEFAULT 'Bom',
    observacoes TEXT,
    status TEXT NOT NULL DEFAULT 'disponivel',
    vendido_em TEXT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE INDEX IF NOT EXISTS idx_itens_edicao ON itens(edicao_id);
  CREATE INDEX IF NOT EXISTS idx_itens_status ON itens(status);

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

// Migração: bancos anteriores ao split edições/itens tinham tudo numa única
// tabela `livros`. Se ela ainda existir, cada linha vira 1 edição (com
// NanoID novo) + 1 item apontando pra ela, e a tabela antiga é descartada
// em seguida — sem cópia de segurança. Roda uma vez só — na próxima
// inicialização `livros` não existe mais e este bloco é pulado.
const tabelaLivrosAntiga = db.prepare(
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'livros'",
).get()

if (tabelaLivrosAntiga) {
  const linhasAntigas = db.prepare("SELECT * FROM livros").all() as Record<
    string,
    SQLInputValue
  >[]

  const inserirEdicaoMigracao = db.prepare(`
    INSERT INTO edicoes (
      id, tipo, isbn, titulo, subtitulo, autores, editora, ano_publicacao,
      paginas, idioma, categorias, capa_path, fonte, external_id, serie,
      volume, criado_em
    ) VALUES (
      :id, :tipo, :isbn, :titulo, :subtitulo, :autores, :editora,
      :ano_publicacao, :paginas, :idioma, :categorias, :capa_path, :fonte,
      :external_id, :serie, :volume, :criado_em
    )
  `)
  const inserirItemMigracao = db.prepare(`
    INSERT INTO itens (
      edicao_id, preco, quantidade, estado_conservacao, observacoes, status,
      criado_em
    ) VALUES (
      :edicao_id, :preco, :quantidade, :estado_conservacao, :observacoes,
      'disponivel', :criado_em
    )
  `)

  for (const linha of linhasAntigas) {
    const idEdicao = gerarIdEdicao()
    inserirEdicaoMigracao.run({
      id: idEdicao,
      tipo: linha.tipo ?? "livro",
      isbn: linha.isbn ?? null,
      titulo: linha.titulo,
      subtitulo: linha.subtitulo ?? null,
      autores: linha.autores ?? "[]",
      editora: linha.editora ?? null,
      ano_publicacao: linha.ano_publicacao ?? null,
      paginas: linha.paginas ?? null,
      idioma: linha.idioma ?? null,
      categorias: linha.categorias ?? "[]",
      capa_path: linha.capa_path ?? null,
      fonte: linha.fonte ?? null,
      external_id: linha.external_id ?? null,
      serie: linha.serie ?? null,
      volume: linha.volume ?? null,
      criado_em: linha.criado_em,
    } as Params)
    inserirItemMigracao.run({
      edicao_id: idEdicao,
      preco: linha.preco ?? 0,
      quantidade: linha.quantidade ?? 1,
      estado_conservacao: linha.estado_conservacao ?? "Bom",
      observacoes: linha.observacoes ?? null,
      criado_em: linha.criado_em,
    } as Params)
  }

  db.exec("DROP TABLE livros")
}

// Defensiva: quem rodou esta branch antes da remoção de `localizacao` já
// tem `itens` criada com a coluna. DROP COLUMN é suportado desde SQLite
// 3.35; roda só se a coluna ainda estiver lá.
const colunaLocalizacao = (
  db.prepare("PRAGMA table_info(itens)").all() as { name: string }[]
).some((c) => c.name === "localizacao")
if (colunaLocalizacao) {
  db.exec("ALTER TABLE itens DROP COLUMN localizacao")
}

function linhaParaLivro(row: LivroJoinRow): Livro {
  return {
    id: row.item_id,
    tipo: row.tipo,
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
    preco: row.preco,
    quantidade: row.quantidade,
    estado_conservacao: row.estado_conservacao,
    observacoes: row.observacoes,
    fonte: row.fonte,
    external_id: row.external_id,
    serie: row.serie,
    volume: row.volume,
    criado_em: row.item_criado_em,
  }
}

const SELECT_JOIN = `
  SELECT
    i.id AS item_id,
    e.id AS edicao_id,
    e.tipo AS tipo,
    e.isbn AS isbn,
    e.titulo AS titulo,
    e.subtitulo AS subtitulo,
    e.autores AS autores,
    e.editora AS editora,
    e.ano_publicacao AS ano_publicacao,
    e.paginas AS paginas,
    e.idioma AS idioma,
    e.categorias AS categorias,
    e.capa_path AS capa_path,
    e.variante_capa AS variante_capa,
    e.fonte AS fonte,
    e.external_id AS external_id,
    e.serie AS serie,
    e.volume AS volume,
    i.preco AS preco,
    i.quantidade AS quantidade,
    i.estado_conservacao AS estado_conservacao,
    i.observacoes AS observacoes,
    i.criado_em AS item_criado_em
  FROM itens i
  JOIN edicoes e ON e.id = i.edicao_id
`

const CAMPOS_EDICAO = [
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
  "variante_capa",
  "fonte",
  "external_id",
  "serie",
  "volume",
] as const

const CAMPOS_ITEM = [
  "preco",
  "quantidade",
  "estado_conservacao",
  "observacoes",
] as const

/**
 * `campo ?? null` colapsaria "campo omitido" (undefined, comum em updates
 * parciais) para "campo explicitamente nulo" — apagando dado que o
 * chamador nem tocou. Aqui só passa null quando o chamador de fato mandou
 * null; omitido continua omitido (undefined), e `atualizarLivro` filtra
 * undefined antes de montar o UPDATE.
 */
function passaNulo<T>(valor: T | null | undefined): T | null | undefined {
  return valor === undefined ? undefined : valor
}

function paramsEdicao(
  livro: Partial<NovoLivro>,
): Record<string, SQLInputValue | undefined> {
  return {
    tipo: livro.tipo,
    isbn: passaNulo(livro.isbn),
    titulo: livro.titulo,
    subtitulo: passaNulo(livro.subtitulo),
    autores: livro.autores !== undefined
      ? JSON.stringify(livro.autores)
      : undefined,
    editora: passaNulo(livro.editora),
    ano_publicacao: passaNulo(livro.ano_publicacao),
    paginas: passaNulo(livro.paginas),
    idioma: passaNulo(livro.idioma),
    categorias: livro.categorias !== undefined
      ? JSON.stringify(livro.categorias)
      : undefined,
    capa_path: passaNulo(livro.capa_path),
    variante_capa: passaNulo(livro.variante_capa),
    fonte: passaNulo(livro.fonte),
    external_id: passaNulo(livro.external_id),
    serie: passaNulo(livro.serie),
    volume: passaNulo(livro.volume),
  }
}

function paramsItem(
  livro: Partial<NovoLivro>,
): Record<string, SQLInputValue | undefined> {
  return {
    preco: livro.preco,
    quantidade: livro.quantidade,
    estado_conservacao: livro.estado_conservacao,
    observacoes: passaNulo(livro.observacoes),
  }
}

/**
 * Cria uma edição nova e um item apontando pra ela. Cadastro rápido
 * continua sendo "uma chamada, um registro completo" — a lógica de
 * reaproveitar uma edição já existente (mesma variante) entra numa PR
 * separada, junto da reescrita das rotas para o modelo edição/item.
 */
/**
 * Insert exige um valor pra toda coluna — diferente do update parcial,
 * "campo omitido" aqui não é uma opção válida. `paramsEdicao`/`paramsItem`
 * podem devolver undefined pra campo omitido (pensado pro update); no
 * insert isso vira null, já que node:sqlite rejeita bind de undefined.
 */
function paraInsercao(
  params: Record<string, SQLInputValue | undefined>,
): Params {
  return Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, v === undefined ? null : v]),
  ) as Params
}

export function inserirLivro(livro: NovoLivro): Livro {
  const idEdicao = gerarIdEdicao()
  const paramsE = {
    id: idEdicao,
    ...paraInsercao(paramsEdicao(livro)),
  } as Params
  db.prepare(`
    INSERT INTO edicoes (id, ${CAMPOS_EDICAO.join(", ")})
    VALUES (:id, ${CAMPOS_EDICAO.map((c) => `:${c}`).join(", ")})
  `).run(paramsE)

  const paramsI = {
    edicao_id: idEdicao,
    ...paraInsercao(paramsItem(livro)),
  } as Params
  const info = db.prepare(`
    INSERT INTO itens (edicao_id, ${CAMPOS_ITEM.join(", ")})
    VALUES (:edicao_id, ${CAMPOS_ITEM.map((c) => `:${c}`).join(", ")})
  `).run(paramsI)

  return obterLivro(Number(info.lastInsertRowid))!
}

export function obterLivro(id: number): Livro | null {
  const row = db.prepare(`${SELECT_JOIN} WHERE i.id = ?`).get(
    id,
  ) as unknown as LivroJoinRow | undefined
  return row ? linhaParaLivro(row) : null
}

function normalizar(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase()
}

function autoresNormalizados(autores: string[]): string {
  return JSON.stringify([...autores].map(normalizar).sort())
}

interface CandidataEdicao {
  id: string
  isbn: string | null
  titulo: string
  autores: string
  editora: string | null
  idioma: string | null
  ano_publicacao: number | null
  variante_capa: string | null
  serie: string | null
  volume: string | null
}

/**
 * Mesma edição = mesmo ISBN (quando ambos os lados têm um; se só um lado
 * tiver, não casa) ou mesma combinação título+autores+série+volume
 * (quando nenhum dos dois tem ISBN pra comparar) — **e**, nos dois casos,
 * idioma + editora + ano_publicacao + variante_capa também precisam
 * bater. Essas quatro são sinais estruturados de "edição diferente da
 * mesma obra" (definidos no ROADMAP §2): tradução diferente, editora
 * diferente (ex. PT vs BR), reimpressão/nova edição com ano diferente, ou
 * uma variante de capa anotada à mão — mesmo que o ISBN seja o mesmo
 * (comum em obras japonesas agrupadas por um único ISBN internacional).
 * Usado na importação pra decidir se uma linha do CSV é um livro novo ou
 * uma cópia a mais de um já catalogado.
 */
function mesmaEdicao(livro: NovoLivro, candidata: CandidataEdicao): boolean {
  if (livro.isbn || candidata.isbn) {
    if (normalizar(livro.isbn) !== normalizar(candidata.isbn)) return false
  } else if (
    normalizar(livro.titulo) !== normalizar(candidata.titulo) ||
    normalizar(livro.serie) !== normalizar(candidata.serie) ||
    normalizar(livro.volume) !== normalizar(candidata.volume) ||
    autoresNormalizados(livro.autores) !==
      autoresNormalizados(JSON.parse(candidata.autores))
  ) {
    return false
  }

  return (
    normalizar(livro.editora) === normalizar(candidata.editora) &&
    normalizar(livro.idioma) === normalizar(candidata.idioma) &&
    (livro.ano_publicacao ?? null) === (candidata.ano_publicacao ?? null) &&
    normalizar(livro.variante_capa) === normalizar(candidata.variante_capa)
  )
}

function encontrarEdicaoEquivalente(livro: NovoLivro): string | null {
  const candidatas = db.prepare(`
    SELECT id, isbn, titulo, autores, editora, idioma, ano_publicacao,
      variante_capa, serie, volume
    FROM edicoes WHERE tipo = ?
  `).all(livro.tipo) as unknown as CandidataEdicao[]

  return candidatas.find((c) => mesmaEdicao(livro, c))?.id ?? null
}

function encontrarItemEquivalente(
  edicaoId: string,
  livro: NovoLivro,
): number | null {
  const row = db.prepare(`
    SELECT id FROM itens
    WHERE edicao_id = ? AND status = 'disponivel'
      AND estado_conservacao = ? AND preco = ?
    LIMIT 1
  `).get(edicaoId, livro.estado_conservacao, livro.preco) as
    | { id: number }
    | undefined
  return row?.id ?? null
}

/**
 * Ponto de entrada da importação: evita duplicar edição já catalogada.
 * Se a edição já existe e há um item com mesmo estado/preço, soma a
 * quantidade; se a edição existe mas não há item equivalente, cria só o
 * item (reaproveitando a edição); senão, cadastra edição + item do zero.
 */
export function importarLivro(
  livro: NovoLivro,
): { livro: Livro; criado: boolean } {
  const edicaoId = encontrarEdicaoEquivalente(livro)
  if (!edicaoId) {
    return { livro: inserirLivro(livro), criado: true }
  }

  const itemId = encontrarItemEquivalente(edicaoId, livro)
  if (itemId) {
    const atual = obterLivro(itemId)!
    db.prepare("UPDATE itens SET quantidade = :quantidade WHERE id = :id")
      .run({ quantidade: atual.quantidade + livro.quantidade, id: itemId })
    return { livro: obterLivro(itemId)!, criado: false }
  }

  const paramsI = {
    edicao_id: edicaoId,
    ...paraInsercao(paramsItem(livro)),
  } as Params
  const info = db.prepare(`
    INSERT INTO itens (edicao_id, ${CAMPOS_ITEM.join(", ")})
    VALUES (:edicao_id, ${CAMPOS_ITEM.map((c) => `:${c}`).join(", ")})
  `).run(paramsI)
  return { livro: obterLivro(Number(info.lastInsertRowid))!, criado: false }
}

export function atualizarLivro(
  id: number,
  dados: Partial<NovoLivro>,
): Livro | null {
  const atual = obterLivro(id)
  if (!atual) return null

  const camposE = Object.entries(paramsEdicao(dados)).filter((
    e,
  ): e is [string, SQLInputValue] => e[1] !== undefined)
  if (camposE.length > 0) {
    const edicaoIdRow = db.prepare("SELECT edicao_id FROM itens WHERE id = ?")
      .get(id) as { edicao_id: string }
    const set = camposE.map(([k]) => `${k} = :${k}`).join(", ")
    db.prepare(`UPDATE edicoes SET ${set} WHERE id = :edicao_id`).run({
      ...Object.fromEntries(camposE),
      edicao_id: edicaoIdRow.edicao_id,
    } as Params)
  }

  const camposI = Object.entries(paramsItem(dados)).filter((
    e,
  ): e is [string, SQLInputValue] => e[1] !== undefined)
  if (camposI.length > 0) {
    const set = camposI.map(([k]) => `${k} = :${k}`).join(", ")
    db.prepare(`UPDATE itens SET ${set} WHERE id = :id`).run({
      ...Object.fromEntries(camposI),
      id,
    } as Params)
  }

  return obterLivro(id)
}

/**
 * Remove o item de estoque. A edição (e a capa) permanece catalogada mesmo
 * sem nenhum item associado — decisão registrada como pergunta em aberto
 * no ROADMAP; pode virar exclusão em cascata depois se fizer mais sentido.
 */
export function excluirLivro(id: number): Livro | null {
  const livro = obterLivro(id)
  if (!livro) return null
  db.prepare("DELETE FROM itens WHERE id = ?").run(id)
  return livro
}

export function listarLivros(
  opts: {
    busca?: string
    ordenar?: string
    tipo?: string
    limite?: number
    deslocamento?: number
  } = {},
): { itens: Livro[]; total: number } {
  const clauses: string[] = []
  const params: Params = {}

  if (opts.busca) {
    clauses.push(
      "(e.isbn LIKE :busca OR e.titulo LIKE :busca OR e.autores LIKE :busca OR e.editora LIKE :busca)",
    )
    params.busca = `%${opts.busca}%`
  }

  if (opts.tipo) {
    clauses.push("e.tipo = :tipo")
    params.tipo = opts.tipo
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""

  const ordens: Record<string, string> = {
    titulo_asc: "e.titulo COLLATE NOCASE ASC",
    criado_em_desc: "i.criado_em DESC",
    preco_asc: "i.preco ASC",
    preco_desc: "i.preco DESC",
  }
  const orderBy = ordens[opts.ordenar ?? ""] ?? ordens.criado_em_desc

  const total = (
    db.prepare(
      `SELECT COUNT(*) AS total FROM itens i JOIN edicoes e ON e.id = i.edicao_id ${where}`,
    ).get(params) as { total: number }
  ).total
  const limite = Math.min(Math.max(opts.limite ?? 50, 1), 100)
  const deslocamento = Math.max(opts.deslocamento ?? 0, 0)
  const rows = db.prepare(
    `${SELECT_JOIN} ${where} ORDER BY ${orderBy} LIMIT :limite OFFSET :deslocamento`,
  ).all({ ...params, limite, deslocamento }) as unknown as LivroJoinRow[]
  return { itens: rows.map(linhaParaLivro), total }
}

export function listarTodosLivros(): Livro[] {
  const rows = db.prepare(`${SELECT_JOIN} ORDER BY i.criado_em DESC`).all() as
    unknown as LivroJoinRow[]
  return rows.map(linhaParaLivro)
}

export function contarPorCapa(capaPath: string): number {
  return (db.prepare("SELECT COUNT(*) AS total FROM edicoes WHERE capa_path = ?")
    .get(capaPath) as { total: number }).total
}

export function obterEdicaoIdDoItem(id: number): string | null {
  const row = db.prepare("SELECT edicao_id FROM itens WHERE id = ?").get(
    id,
  ) as { edicao_id: string } | undefined
  return row?.edicao_id ?? null
}

export function definirCapaEdicao(edicaoId: string, capaPath: string): void {
  db.prepare("UPDATE edicoes SET capa_path = :capa_path WHERE id = :id").run({
    capa_path: capaPath,
    id: edicaoId,
  })
}

export function contarPorIsbn(
  isbn: string | null | undefined,
): { quantidade_existente: number } {
  if (!isbn) return { quantidade_existente: 0 }
  const row = db.prepare(`
    SELECT COALESCE(SUM(i.quantidade), 0) AS total
    FROM itens i
    JOIN edicoes e ON e.id = i.edicao_id
    WHERE e.isbn = ?
  `).get(isbn) as { total: number }
  return { quantidade_existente: row.total }
}

export function estatisticas(): {
  total_itens: number
  total_livros: number
  valor_total: number
} {
  const row = db.prepare(
    "SELECT COALESCE(SUM(quantidade), 0) AS total, COALESCE(SUM(preco * quantidade), 0) AS valor FROM itens",
  ).get() as { total: number; valor: number }
  // total_livros fica como alias temporário para clientes anteriores.
  return {
    total_itens: row.total,
    total_livros: row.total,
    valor_total: row.valor,
  }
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
