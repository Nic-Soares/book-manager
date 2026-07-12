import sharp from "npm:sharp@^0.33"

const CAPAS_DIR = Deno.env.get("ESTANTE_CAPAS_DIR") ??
  new URL("../capas/", import.meta.url).pathname

const LARGURA_ALVO = 500
const QUALIDADE_JPEG = 78
const CAPA_PATH_VALIDA = /^capas\/[A-Za-z0-9_-]{1,80}\.jpg$/
const HOSTS_DE_CAPA = new Set([
  "books.google.com",
  "books.googleusercontent.com",
  "lh3.googleusercontent.com",
  "s4.anilist.co",
  "covers.openlibrary.org",
])

function urlDeCapaPermitida(valor: string): boolean {
  try {
    const url = new URL(valor)
    return url.protocol === "https:" && !url.username && !url.password && HOSTS_DE_CAPA.has(url.hostname)
  } catch {
    return false
  }
}

await Deno.mkdir(CAPAS_DIR, { recursive: true })

/**
 * Downloads a cover image from `url`, resizes it to ~500px width and
 * re-encodes as JPEG, saving it under capas/{isbn}.jpg. Returns the
 * relative path stored in the database, or null on any failure — a
 * missing cover must never block cataloging.
 */
export async function baixarEProcessarCapa(
  url: string,
  isbn: string,
): Promise<string | null> {
  try {
    if (!urlDeCapaPermitida(url) || !/^[A-Za-z0-9_-]{1,80}$/.test(isbn)) return null
    const res = await fetch(url, { redirect: "error" })
    if (!res.ok) return null
    const tamanho = Number(res.headers.get("content-length") ?? 0)
    if (tamanho > 10_000_000) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length === 0) return null

    const processado = await sharp(bytes)
      .resize({ width: LARGURA_ALVO, withoutEnlargement: true })
      .jpeg({ quality: QUALIDADE_JPEG })
      .toBuffer()

    const nomeArquivo = `${isbn}.jpg`
    await Deno.writeFile(`${CAPAS_DIR}${nomeArquivo}`, processado)
    return `capas/${nomeArquivo}`
  } catch {
    return null
  }
}

/** Removes a cover file from disk; ignores missing files. */
export async function removerCapa(capaPath: string | null): Promise<void> {
  if (!capaPath || !CAPA_PATH_VALIDA.test(capaPath)) return
  try {
    const nomeArquivo = capaPath.replace(/^capas\//, "")
    await Deno.remove(`${CAPAS_DIR}${nomeArquivo}`)
  } catch {
    // already gone, nothing to do
  }
}

/** Sweeps capas/ for files with no matching livro.capa_path, deleting orphans. */
export async function limparCapasOrfas(
  capasEmUso: Set<string>,
): Promise<number> {
  let removidas = 0
  for await (const entry of Deno.readDir(CAPAS_DIR)) {
    if (!entry.isFile) continue
    const relPath = `capas/${entry.name}`
    if (!capasEmUso.has(relPath)) {
      await Deno.remove(`${CAPAS_DIR}${entry.name}`)
      removidas++
    }
  }
  return removidas
}
