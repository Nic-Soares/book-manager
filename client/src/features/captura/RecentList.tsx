import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { detalhesDaEdicao, ROTULOS_TIPO } from "@/lib/apresentacao"
import { Badge } from "@/components/ui/badge"
import { BookOpen } from "lucide-react"

function formatarBRL(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export function RecentList() {
  const { data: livros } = useQuery({
    queryKey: ["livros", { ordenar: "criado_em_desc" }],
    queryFn: () => api.listarLivros({ ordenar: "criado_em_desc" }),
  })

  const recentes = livros?.slice(0, 20) ?? []

  if (recentes.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted-foreground py-12">
        <BookOpen className="size-8" />
        <p className="text-sm">Nenhum livro cadastrado ainda</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col divide-y">
      {recentes.map((livro) => (
        <div key={livro.id} className="flex items-center gap-3 py-2">
          <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-muted">
            {livro.capa_path && (
              <img
                src={`/${livro.capa_path}`}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <p className="truncate text-sm font-medium">{livro.titulo}</p>
              <Badge variant={livro.tipo === "livro" ? "outline" : "secondary"}>
                {ROTULOS_TIPO[livro.tipo]}
              </Badge>
            </div>
            {detalhesDaEdicao(livro) && (
              <p className="truncate text-xs text-muted-foreground">
                {detalhesDaEdicao(livro)}
              </p>
            )}
            <p className="truncate text-xs text-muted-foreground">
              {livro.autores.join(", ") || "Autor desconhecido"}
            </p>
          </div>
          <div className="shrink-0 text-sm font-medium tabular-nums">
            {formatarBRL(livro.preco)}
          </div>
        </div>
      ))}
    </div>
  )
}
