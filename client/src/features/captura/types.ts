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
  variante_capa: null,
  preco: 0,
  quantidade: 1,
  estado_conservacao: "Bom",
  observacoes: null,
  fonte: "manual",
  external_id: null,
  serie: null,
  volume: null,
}

export type EstadoCaptura = "pronto" | "salvando"
