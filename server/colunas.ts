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
  "observacoes",
  "fonte",
  "external_id",
  "serie",
  "volume",
  "criado_em",
] as const

export type ColunaExportavel = (typeof COLUNAS_EXPORTAVEIS)[number]
