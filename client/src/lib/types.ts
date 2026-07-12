export type EstadoConservacao =
  | "Novo"
  | "Como Novo"
  | "Muito Bom"
  | "Bom"
  | "Aceitável"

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
  estado_conservacao: EstadoConservacao
  localizacao: string | null
  observacoes: string | null
  fonte: "manual" | "google_books" | "anilist" | null
  external_id: string | null
  serie: string | null
  volume: string | null
  criado_em: string
}

export type NovoLivro = Omit<Livro, "id" | "criado_em">

export interface LookupResult {
  encontrado: boolean
  fonte: "cache" | "google_books" | "open_library" | null
  isbn: string
  titulo?: string
  subtitulo?: string
  autores?: string[]
  editora?: string
  ano_publicacao?: number
  paginas?: number
  idioma?: string
  categorias?: string[]
  capa_path?: string | null
  duplicado?: {
    quantidade_existente: number
    localizacoes: string[]
  }
}

export interface CandidatoLivro {
  fonte: "google_books" | "anilist"
  tipo: "livro" | "manga"
  external_id?: string
  serie?: string
  volume?: string
  isbn?: string
  titulo: string
  subtitulo?: string
  autores: string[]
  editora?: string
  ano_publicacao?: number
  paginas?: number
  categorias: string[]
  capa_url?: string
}

export interface EstatisticasAcervo {
  total_itens: number
  total_livros: number
  valor_total: number
}

export type FormatoExportacao = "csv" | "xlsx"

export const COLUNAS_EXPORTAVEIS = [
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
  "criado_em",
] as const

export type ColunaExportavel = (typeof COLUNAS_EXPORTAVEIS)[number]

export const ESTADOS_CONSERVACAO: EstadoConservacao[] = [
  "Novo",
  "Como Novo",
  "Muito Bom",
  "Bom",
  "Aceitável",
]
