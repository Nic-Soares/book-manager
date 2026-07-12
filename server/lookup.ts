import { contarPorIsbn, gravarCache, obterCache } from "./db.ts"
import { baixarEProcessarCapa } from "./imagem.ts"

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

interface MetadadosBrutos {
  titulo?: string
  subtitulo?: string
  autores?: string[]
  editora?: string
  ano_publicacao?: number
  paginas?: number
  idioma?: string
  categorias?: string[]
  capaUrl?: string
}

async function buscarGoogleBooks(isbn: string): Promise<MetadadosBrutos | null> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`,
    )
    if (!res.ok) return null
    const data = await res.json()
    const item = data.items?.[0]
    if (!item) return null
    const info = item.volumeInfo ?? {}
    const ano = info.publishedDate
      ? Number.parseInt(info.publishedDate.slice(0, 4), 10)
      : undefined
    const capaUrl = info.imageLinks?.thumbnail?.replace(/^http:/, "https:")
    return {
      titulo: info.title,
      subtitulo: info.subtitle,
      autores: info.authors,
      editora: info.publisher,
      ano_publicacao: Number.isFinite(ano) ? ano : undefined,
      paginas: info.pageCount,
      idioma: info.language,
      categorias: info.categories,
      capaUrl,
    }
  } catch {
    return null
  }
}

async function buscarOpenLibrary(isbn: string): Promise<MetadadosBrutos | null> {
  try {
    const res = await fetch(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
    )
    if (!res.ok) return null
    const data = await res.json()
    const item = data[`ISBN:${isbn}`]
    if (!item) return null
    const ano = item.publish_date
      ? Number.parseInt(String(item.publish_date).slice(-4), 10)
      : undefined
    return {
      titulo: item.title,
      subtitulo: item.subtitle,
      autores: item.authors?.map((a: { name: string }) => a.name),
      editora: item.publishers?.[0]?.name,
      ano_publicacao: Number.isFinite(ano) ? ano : undefined,
      paginas: item.number_of_pages,
      idioma: undefined,
      categorias: item.subjects?.map((s: { name: string }) => s.name),
      capaUrl: item.cover?.large ?? item.cover?.medium ?? item.cover?.small,
    }
  } catch {
    return null
  }
}

function comDuplicidade(resultado: LookupResult): LookupResult {
  const dup = contarPorIsbn(resultado.isbn)
  if (dup.quantidade_existente > 0) {
    resultado.duplicado = dup
  }
  return resultado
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

async function buscarGoogleBooksPorTitulo(
  titulo: string,
): Promise<CandidatoLivro[]> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=intitle:${
        encodeURIComponent(titulo)
      }&maxResults=6`,
    )
    if (!res.ok) return []
    const data = await res.json()
    const items = data.items ?? []
    return items
      .filter((item: { volumeInfo?: { title?: string } }) =>
        item.volumeInfo?.title
      )
      .map((item: {
        id: string
        volumeInfo: {
          title: string
          subtitle?: string
          authors?: string[]
          publisher?: string
          publishedDate?: string
          pageCount?: number
          categories?: string[]
          imageLinks?: { thumbnail?: string }
          industryIdentifiers?: { type: string; identifier: string }[]
        }
      }): CandidatoLivro => {
        const info = item.volumeInfo
        const ano = info.publishedDate
          ? Number.parseInt(info.publishedDate.slice(0, 4), 10)
          : undefined
        const isbn13 = info.industryIdentifiers?.find((i) =>
          i.type === "ISBN_13"
        )?.identifier
        return {
          fonte: "google_books",
          tipo: "livro",
          external_id: item.id,
          isbn: isbn13,
          titulo: info.title,
          subtitulo: info.subtitle,
          autores: info.authors ?? [],
          editora: info.publisher,
          ano_publicacao: Number.isFinite(ano) ? ano : undefined,
          paginas: info.pageCount,
          categorias: info.categories ?? [],
          capa_url: info.imageLinks?.thumbnail?.replace(/^http:/, "https:"),
        }
      })
  } catch {
    return []
  }
}

const ANILIST_QUERY = `
  query ($search: String) {
    Page(perPage: 6) {
      media(search: $search, type: MANGA) {
        id
        title { romaji english }
        coverImage { large }
        staff(perPage: 3) { nodes { name { full } } }
        genres
        startDate { year }
      }
    }
  }
`

async function buscarAniListPorTitulo(
  titulo: string,
): Promise<CandidatoLivro[]> {
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: ANILIST_QUERY,
        variables: { search: titulo },
      }),
    })
    if (!res.ok) return []
    const data = await res.json()
    const media = data.data?.Page?.media ?? []
    return media.map((m: {
      id: number
      title: { romaji?: string; english?: string }
      coverImage?: { large?: string }
      staff?: { nodes?: { name?: { full?: string } }[] }
      genres?: string[]
      startDate?: { year?: number }
    }): CandidatoLivro => ({
      fonte: "anilist",
      tipo: "manga",
      external_id: String(m.id),
      serie: m.title.english ?? m.title.romaji ?? "",
      titulo: m.title.english ?? m.title.romaji ?? "",
      autores: m.staff?.nodes?.map((n) => n.name?.full).filter((
        n,
      ): n is string => !!n) ?? [],
      ano_publicacao: m.startDate?.year,
      categorias: m.genres ?? [],
      capa_url: m.coverImage?.large,
    })).filter((c: CandidatoLivro) => c.titulo)
  } catch {
    return []
  }
}

/**
 * Busca por nome quando não há código de barras ou o ISBN não é encontrado
 * nas fontes de catálogo geral. AniList cobre mangás/HQs (organizados por
 * série, não por edição impressa) que Google Books/Open Library raramente
 * indexam — não tem ISBN nem editora nacional, só título/autor/capa/gênero.
 */
export async function buscarPorTitulo(
  titulo: string,
): Promise<CandidatoLivro[]> {
  const [google, anilist] = await Promise.all([
    buscarGoogleBooksPorTitulo(titulo),
    buscarAniListPorTitulo(titulo),
  ])
  return [...google, ...anilist]
}

export async function buscarLivro(isbnBruto: string): Promise<LookupResult> {
  const isbn = isbnBruto.replace(/[\s-]/g, "")

  const cache = obterCache(isbn) as LookupResult | null
  if (cache) {
    return comDuplicidade({ ...cache, fonte: "cache" })
  }

  for (
    const [fonte, buscar] of [
      ["google_books", buscarGoogleBooks],
      ["open_library", buscarOpenLibrary],
    ] as const
  ) {
    const metadados = await buscar(isbn)
    if (!metadados || !metadados.titulo) continue

    const capa_path = metadados.capaUrl
      ? await baixarEProcessarCapa(metadados.capaUrl, isbn)
      : null

    const resultado: LookupResult = {
      encontrado: true,
      fonte,
      isbn,
      titulo: metadados.titulo,
      subtitulo: metadados.subtitulo,
      autores: metadados.autores ?? [],
      editora: metadados.editora,
      ano_publicacao: metadados.ano_publicacao,
      paginas: metadados.paginas,
      idioma: metadados.idioma,
      categorias: metadados.categorias ?? [],
      capa_path,
    }

    gravarCache(isbn, resultado)
    return comDuplicidade(resultado)
  }

  return comDuplicidade({ encontrado: false, fonte: null, isbn })
}
