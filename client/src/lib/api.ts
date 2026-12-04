import type {
  CandidatoLivro,
  ColunaExportavel,
  EstatisticasAcervo,
  FormatoExportacao,
  Livro,
  LookupResult,
  NovoLivro,
} from "@/lib/types"

const BASE = "/api"

export interface PaginaLivros {
  itens: Livro[]
  total: number
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    ...init,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({ erro: res.statusText }))
    throw new Error(body.erro ?? `Erro ${res.status}`)
  }
  if (res.status === 204) return undefined as T
  return res.json()
}

export const api = {
  lookup: (isbn: string) => request<LookupResult>(`/lookup/${isbn}`),

  buscarPorTitulo: (titulo: string) =>
    request<{ candidatos: CandidatoLivro[] }>(
      `/lookup/titulo?q=${encodeURIComponent(titulo)}`,
    ).then((r) => r.candidatos),

  listarLivros: (params?: {
    busca?: string
    ordenar?: string
  }): Promise<Livro[]> => {
    const qs = new URLSearchParams()
    if (params?.busca) qs.set("busca", params.busca)
    if (params?.ordenar) qs.set("ordenar", params.ordenar)
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    return request<{ itens: Livro[] }>(`/itens${suffix}`).then((r) => r.itens)
  },

  listarPaginaLivros: (params: {
    busca?: string
    ordenar?: string
    limite: number
    deslocamento: number
  }) => {
    const qs = new URLSearchParams()
    if (params.busca) qs.set("busca", params.busca)
    if (params.ordenar) qs.set("ordenar", params.ordenar)
    qs.set("limite", String(params.limite))
    qs.set("deslocamento", String(params.deslocamento))
    return request<PaginaLivros>(`/itens?${qs.toString()}`)
  },

  estatisticas: () => request<EstatisticasAcervo>("/itens/estatisticas"),

  criarLivro: (livro: NovoLivro & { capa_url?: string }) =>
    request<Livro>("/itens", {
      method: "POST",
      body: JSON.stringify(livro),
    }),

  atualizarLivro: (id: number, livro: Partial<NovoLivro>) =>
    request<Livro>(`/itens/${id}`, {
      method: "PATCH",
      body: JSON.stringify(livro),
    }),

  excluirLivro: (id: number) =>
    request<void>(`/itens/${id}`, { method: "DELETE" }),

  excluirLivros: (ids: number[]) =>
    request<{ excluidos: number[] }>("/itens/excluir-lote", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),

  trocarCapa: async (id: number, arquivo: File) => {
    const form = new FormData()
    form.append("arquivo", arquivo)
    const res = await fetch(`${BASE}/itens/${id}/capa`, {
      method: "POST",
      body: form,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ erro: res.statusText }))
      throw new Error(body.erro ?? `Erro ${res.status}`)
    }
    return res.json() as Promise<Livro>
  },

  verificarDuplicidade: (isbn: string) =>
    request<{ quantidade_existente: number }>(
      `/itens/duplicidade/${isbn}`,
    ),

  configGet: (chave: string) =>
    request<{ chave: string; valor: string | null }>(`/config/${chave}`),

  configSet: (chave: string, valor: string) =>
    request<void>(`/config/${chave}`, {
      method: "PUT",
      body: JSON.stringify({ valor }),
    }),

  exportarUrl: (formato: FormatoExportacao, colunas: ColunaExportavel[]) => {
    const qs = new URLSearchParams()
    qs.set("formato", formato)
    qs.set("colunas", colunas.join(","))
    return `${BASE}/export?${qs.toString()}`
  },

  importarCsv: async (file: File) => {
    const form = new FormData()
    form.append("arquivo", file)
    const res = await fetch(`${BASE}/import`, { method: "POST", body: form })
    if (!res.ok) {
      const body = await res.json().catch(() => ({ erro: res.statusText }))
      throw new Error(body.erro ?? `Erro ${res.status}`)
    }
    return res.json() as Promise<
      { importados: number; criados: number; atualizados: number }
    >
  },
}
