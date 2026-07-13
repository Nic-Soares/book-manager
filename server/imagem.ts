const CAPAS_DIR = Deno.env.get("ESTANTE_CAPAS_DIR") ??
  new URL("../capas/", import.meta.url).pathname;

/** Compartilhado com server/routes/livros.ts para validar capa_path recebido do cliente. */
export const CAPA_PATH_VALIDA =
  /^capas\/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp|gif)$/;

const HOSTS_DE_CAPA = new Set([
  "books.google.com",
  "books.googleusercontent.com",
  "lh3.googleusercontent.com",
  "s4.anilist.co",
  "covers.openlibrary.org",
]);

function urlDeCapaPermitida(valor: string): boolean {
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && !url.username && !url.password &&
      HOSTS_DE_CAPA.has(url.hostname);
  } catch {
    return false;
  }
}

await Deno.mkdir(CAPAS_DIR, { recursive: true });

/**
 * Baixa a imagem de capa de `url` e grava em capas/{id}.{ext} exatamente
 * como recebida — sem redimensionar nem reencodar (ver ROADMAP: decisão de
 * manter a capa original, inclusive de uploads manuais). Retorna o caminho
 * relativo gravado no banco, ou null em qualquer falha — capa ausente nunca
 * pode travar o cadastro.
 */
export async function baixarEProcessarCapa(
  url: string,
  id: string,
): Promise<string | null> {
  try {
    if (!urlDeCapaPermitida(url) || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) {
      return null;
    }
    const res = await fetch(url, { redirect: "error" });
    if (!res.ok) return null;
    const tamanho = Number(res.headers.get("content-length") ?? 0);
    if (tamanho > 10_000_000) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return await gravarCapa(bytes, id);
  } catch {
    return null;
  }
}

/**
 * Grava bytes de capa enviados diretamente pelo usuário (upload manual) —
 * mesmo destino/validação de `baixarEProcessarCapa`, sem a etapa de fetch.
 * Cobre o caso em que nenhuma das fontes automáticas encontrou capa, ou o
 * usuário quer substituir a capa por uma foto/scan da cópia física.
 */
export async function salvarCapaEnviada(
  bytes: Uint8Array,
  id: string,
): Promise<string | null> {
  try {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
    return await gravarCapa(bytes, id);
  } catch {
    return null;
  }
}

async function gravarCapa(
  bytes: Uint8Array,
  id: string,
): Promise<string | null> {
  if (bytes.length === 0 || bytes.length > 10_000_000) return null;
  const extensao = extensaoDaImagem(bytes);
  if (!extensao) return null;

  const nomeArquivo = `${id}.${extensao}`;
  await Deno.writeFile(`${CAPAS_DIR}${nomeArquivo}`, bytes);
  return `capas/${nomeArquivo}`;
}

/**
 * Não confiamos no Content-Type enviado pelo navegador ou por uma fonte
 * remota: ele pode estar ausente ou ser falsificado. A assinatura evita
 * gravar outros formatos na pasta pública de capas.
 */
function extensaoDaImagem(
  bytes: Uint8Array,
): "jpg" | "png" | "webp" | "gif" | null {
  if (
    bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpg";
  }
  if (
    bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 &&
    bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d &&
    bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  if (
    bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 &&
    bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) return "gif";
  if (
    bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 &&
    bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 &&
    bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "webp";
  return null;
}

/** Removes a cover file from disk; ignores missing files. */
export async function removerCapa(capaPath: string | null): Promise<void> {
  if (!capaPath || !CAPA_PATH_VALIDA.test(capaPath)) return;
  try {
    const nomeArquivo = capaPath.replace(/^capas\//, "");
    await Deno.remove(`${CAPAS_DIR}${nomeArquivo}`);
  } catch {
    // already gone, nothing to do
  }
}

/** Sweeps capas/ for files with no matching livro.capa_path, deleting orphans. */
export async function limparCapasOrfas(
  capasEmUso: Set<string>,
): Promise<number> {
  let removidas = 0;
  for await (const entry of Deno.readDir(CAPAS_DIR)) {
    if (!entry.isFile) continue;
    const relPath = `capas/${entry.name}`;
    if (!capasEmUso.has(relPath)) {
      await Deno.remove(`${CAPAS_DIR}${entry.name}`);
      removidas++;
    }
  }
  return removidas;
}
