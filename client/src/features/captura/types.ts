import type { NovoLivro } from "@/lib/types"

export type FormValues = NovoLivro

export const FORM_VAZIO: FormValues = {
  tipo: "livro",
  isbn: "",
  titulo: "",
  subtitulo: null,
  autores: [],
  editora: null,
  ano_publicacao: null,
  paginas: null,
  idioma: null,
  categorias: [],
  capa_path: null,
  preco: 0,
  quantidade: 1,
  estado_conservacao: "Bom",
  localizacao: null,
  observacoes: null,
  fonte: "manual",
  external_id: null,
  serie: null,
  volume: null,
}

export type EstadoCaptura =
  | "aguardando"
  | "buscando"
  | "selecionando"
  | "revisao"
  | "salvando"

export type ModoBusca = "isbn" | "titulo"
