import type { Livro } from "./types"

export const ROTULOS_TIPO: Record<Livro["tipo"], string> = {
  livro: "Livro",
  manga: "Mangá",
  hq: "HQ",
}

/** Mostra a identificação editorial de obras em série, independentemente do tipo. */
export function detalhesDaEdicao(livro: Livro): string | null {
  const partes = [livro.serie]
  if (livro.volume) partes.push(`Vol. ${livro.volume}`)
  return partes.filter(Boolean).join(" · ") || null
}
