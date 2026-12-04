import { DatabaseSync } from "node:sqlite"
import type { SQLInputValue } from "node:sqlite"
import { customAlphabet } from "nanoid"
import { registrarNoCatalogo } from "./catalogo.ts"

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

// Dedup de segurança na inicialização: colapsa edições/itens duplicados já
// gravados (ver `deduplicarAcervo`). No-op em bancos sem duplicata.
deduplicarAcervo()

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

  // Toda edição nova alimenta o banco de consulta (ROADMAP §9) — só aqui,
  // porque inserirLivro só roda quando não existe edição equivalente
  // (ver importarLivro). Exclusão não tem simétrico: excluirLivro nunca
  // chama nada daqui, o catálogo só cresce.
  registrarNoCatalogo({
    id: idEdicao,
    tipo: livro.tipo,
    isbn: livro.isbn,
    titulo: livro.titulo,
    subtitulo: livro.subtitulo,
    autores: livro.autores,
    editora: livro.editora,
    ano_publicacao: livro.ano_publicacao,
    paginas: livro.paginas,
    idioma: livro.idioma,
    categorias: livro.categorias,
    capa_path: livro.capa_path,
    variante_capa: livro.variante_capa,
    fonte: livro.fonte,
    external_id: livro.external_id,
    serie: livro.serie,
    volume: livro.volume,
  })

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

interface EdicaoRow {
  id: string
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
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

function linhaParaEdicao(row: EdicaoRow): Edicao {
  return {
    ...row,
    autores: JSON.parse(row.autores),
    categorias: JSON.parse(row.categorias),
  }
}

/** Edição isolada, sem depender de ter algum item de estoque (diferente de
 * obterLivro, que exige o JOIN com itens). */
function obterEdicao(id: string): Edicao | null {
  const row = db.prepare("SELECT * FROM edicoes WHERE id = ?").get(id) as
    | EdicaoRow
    | undefined
  return row ? linhaParaEdicao(row) : null
}

function normalizar(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase()
}

function autoresNormalizados(autores: string[]): string {
  return JSON.stringify([...autores].map(normalizar).sort())
}

/**
 * Subconjunto de campos de uma edição que definem sua identidade — o que
 * distingue "mesma obra, mesma edição" de "edição diferente da mesma obra".
 * `autores` já vem como array (não JSON) pra comparação direta.
 */
interface ChaveEdicao {
  tipo: string
  isbn: string | null
  titulo: string
  autores: string[]
  editora: string | null
  idioma: string | null
  ano_publicacao: number | null
  variante_capa: string | null
  serie: string | null
  volume: string | null
}

/**
 * Mesma edição = mesmo tipo, **e** mesmo ISBN (quando ambos os lados têm
 * um; se só um lado tiver, não casa) ou mesma combinação
 * título+autores+série+volume (quando nenhum dos dois tem ISBN pra
 * comparar), **e**, nos dois casos, idioma + editora + ano_publicacao +
 * variante_capa também precisam bater. Essas quatro são sinais
 * estruturados de "edição diferente da mesma obra" (definidos no ROADMAP
 * §2): tradução diferente, editora diferente (ex. PT vs BR),
 * reimpressão/nova edição com ano diferente, ou uma variante de capa
 * anotada à mão — mesmo que o ISBN seja o mesmo (comum em obras japonesas
 * agrupadas por um único ISBN internacional). Fonte única de verdade da
 * regra de unicidade, usada tanto pra decidir se um cadastro novo
 * reaproveita uma edição existente quanto pra deduplicar edições já
 * gravadas.
 */
function mesmaEdicaoChave(a: ChaveEdicao, b: ChaveEdicao): boolean {
  if (a.tipo !== b.tipo) return false

  if (a.isbn || b.isbn) {
    if (normalizar(a.isbn) !== normalizar(b.isbn)) return false
  } else if (
    normalizar(a.titulo) !== normalizar(b.titulo) ||
    normalizar(a.serie) !== normalizar(b.serie) ||
    normalizar(a.volume) !== normalizar(b.volume) ||
    autoresNormalizados(a.autores) !== autoresNormalizados(b.autores)
  ) {
    return false
  }

  return (
    normalizar(a.editora) === normalizar(b.editora) &&
    normalizar(a.idioma) === normalizar(b.idioma) &&
    (a.ano_publicacao ?? null) === (b.ano_publicacao ?? null) &&
    normalizar(a.variante_capa) === normalizar(b.variante_capa)
  )
}

function chaveDeLivro(livro: NovoLivro): ChaveEdicao {
  return {
    tipo: livro.tipo,
    isbn: livro.isbn,
    titulo: livro.titulo,
    autores: livro.autores,
    editora: livro.editora,
    idioma: livro.idioma,
    ano_publicacao: livro.ano_publicacao,
    variante_capa: livro.variante_capa,
    serie: livro.serie,
    volume: livro.volume,
  }
}

interface EdicaoDedupRow {
  id: string
  tipo: string
  isbn: string | null
  titulo: string
  autores: string
  editora: string | null
  idioma: string | null
  ano_publicacao: number | null
  variante_capa: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

function chaveDeEdicaoRow(row: EdicaoDedupRow): ChaveEdicao {
  return { ...row, autores: JSON.parse(row.autores) }
}

/**
 * Devolve o id de uma edição já gravada equivalente a `livro`, ou null se
 * não houver. Filtra por tipo no SQL (barato, indexável) e compara o resto
 * em memória via `mesmaEdicaoChave`. Exportada pra que a rota de cadastro
 * decida, antes de baixar capa, se vai criar edição nova ou reaproveitar.
 */
export function encontrarEdicaoEquivalente(
  livro: NovoLivro,
  ignorarEdicaoId?: string,
): string | null {
  const chaveLivro = chaveDeLivro(livro)
  const candidatas = db.prepare(`
    SELECT id, tipo, isbn, titulo, autores, editora, idioma, ano_publicacao,
      variante_capa, serie, volume, criado_em
    FROM edicoes WHERE tipo = ?
  `).all(livro.tipo) as unknown as EdicaoDedupRow[]

  return candidatas.find((c) =>
    c.id !== ignorarEdicaoId && mesmaEdicaoChave(chaveLivro, chaveDeEdicaoRow(c))
  )?.id ?? null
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
/**
 * Reaproveitar uma edição existente não pode descartar correções que o
 * usuário fez em campos que não definem a identidade dela (ex.: volume,
 * subtítulo, paginas — variam mesmo com ISBN igual, ver mesmaEdicaoChave).
 * Sem isso, digitar o volume que faltava e salvar de novo era um no-op
 * silencioso: a edição já existia, então só o item de estoque era tocado.
 * `capa_path` fica de fora de propósito — troca de capa tem endpoint
 * dedicado (POST /itens/:id/capa) e não deve ser pisada por um cadastro
 * comum que não trouxe capa nova.
 */
function atualizarEdicaoReaproveitada(edicaoId: string, livro: NovoLivro) {
  const paramsE = paramsEdicao(livro)
  delete paramsE.capa_path
  const camposE = Object.entries(paramsE).filter(
    (e): e is [string, SQLInputValue] => e[1] !== undefined,
  )
  if (camposE.length > 0) {
    const set = camposE.map(([k]) => `${k} = :${k}`).join(", ")
    db.prepare(`UPDATE edicoes SET ${set} WHERE id = :id`).run({
      ...Object.fromEntries(camposE),
      id: edicaoId,
    } as Params)
  }

  const atual = obterEdicao(edicaoId)
  if (atual) {
    registrarNoCatalogo({
      id: atual.id,
      tipo: atual.tipo,
      isbn: atual.isbn,
      titulo: atual.titulo,
      subtitulo: atual.subtitulo,
      autores: atual.autores,
      editora: atual.editora,
      ano_publicacao: atual.ano_publicacao,
      paginas: atual.paginas,
      idioma: atual.idioma,
      categorias: atual.categorias,
      capa_path: atual.capa_path,
      variante_capa: atual.variante_capa,
      fonte: atual.fonte,
      external_id: atual.external_id,
      serie: atual.serie,
      volume: atual.volume,
    })
  }
}

export function importarLivro(
  livro: NovoLivro,
): { livro: Livro; criado: boolean } {
  const edicaoId = encontrarEdicaoEquivalente(livro)
  if (!edicaoId) {
    return { livro: inserirLivro(livro), criado: true }
  }

  atualizarEdicaoReaproveitada(edicaoId, livro)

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

interface ItemDedupRow {
  id: number
  preco: number
  quantidade: number
  estado_conservacao: string
  observacoes: string | null
  status: string
}

/**
 * Colapsa duplicatas já gravadas no acervo — corrige bancos que ganharam
 * edições repetidas antes da regra de unicidade valer no cadastro (ex.:
 * importação feita antes da correção, ou o mesmo ISBN escaneado duas vezes
 * gerando duas edições em vez de uma). Roda no startup; é no-op quando não
 * há duplicata.
 *
 * Para cada grupo de edições equivalentes (`mesmaEdicaoChave`): mantém a
 * mais antiga, reaponta os itens das demais pra ela e apaga as edições
 * sobrando. Depois, sob a edição sobrevivente, remove itens byte-a-byte
 * idênticos (mesmo preço/quantidade/estado/observações/status) — mantém um
 * e descarta os demais, **sem somar quantidade**: são o mesmo registro
 * duplicado, não cópias distintas (dois itens que diferem em qualquer
 * campo são preservados como linhas de estoque legítimas). Tudo numa
 * transação. Não remove arquivos de capa: edições equivalentes têm o mesmo
 * `capa_path`, então o sobrevivente mantém a referência.
 */
function deduplicarAcervo(): void {
  const edicoes = db.prepare(`
    SELECT id, tipo, isbn, titulo, autores, editora, idioma, ano_publicacao,
      variante_capa, serie, volume, criado_em
    FROM edicoes
  `).all() as unknown as EdicaoDedupRow[]
  if (edicoes.length < 2) return

  const chaves = edicoes.map(chaveDeEdicaoRow)
  const jaAgrupada = new Set<number>()
  const grupos: EdicaoDedupRow[][] = []

  for (let i = 0; i < edicoes.length; i++) {
    if (jaAgrupada.has(i)) continue
    const grupo = [edicoes[i]]
    for (let j = i + 1; j < edicoes.length; j++) {
      if (jaAgrupada.has(j)) continue
      if (mesmaEdicaoChave(chaves[i], chaves[j])) {
        jaAgrupada.add(j)
        grupo.push(edicoes[j])
      }
    }
    if (grupo.length > 1) grupos.push(grupo)
  }

  if (grupos.length === 0) return

  db.exec("BEGIN")
  try {
    for (const grupo of grupos) {
      // Sobrevivente = a mais antiga; empate desempatado por id (estável).
      grupo.sort((a, b) =>
        a.criado_em !== b.criado_em
          ? (a.criado_em < b.criado_em ? -1 : 1)
          : (a.id < b.id ? -1 : 1)
      )
      const [sobrevivente, ...dups] = grupo
      for (const d of dups) {
        db.prepare("UPDATE itens SET edicao_id = :s WHERE edicao_id = :d")
          .run({ s: sobrevivente.id, d: d.id })
        db.prepare("DELETE FROM edicoes WHERE id = ?").run(d.id)
      }

      const itens = db.prepare(`
        SELECT id, preco, quantidade, estado_conservacao, observacoes, status
        FROM itens WHERE edicao_id = ? ORDER BY id
      `).all(sobrevivente.id) as unknown as ItemDedupRow[]

      const vistos = new Set<string>()
      for (const it of itens) {
        const chave = JSON.stringify([
          it.preco,
          it.quantidade,
          it.estado_conservacao,
          it.observacoes ?? null,
          it.status,
        ])
        if (vistos.has(chave)) {
          db.prepare("DELETE FROM itens WHERE id = ?").run(it.id)
        } else {
          vistos.add(chave)
        }
      }
    }
    db.exec("COMMIT")
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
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
