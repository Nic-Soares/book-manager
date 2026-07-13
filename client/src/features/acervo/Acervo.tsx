import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { Livro } from "@/lib/types"
import { detalhesDaEdicao, ROTULOS_TIPO } from "@/lib/apresentacao"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { ImageOff, Pencil, Search, Trash2, Upload } from "lucide-react"
import { EditarLivroDialog } from "./EditarLivroDialog"
import { ExcluirLivroDialog } from "./ExcluirLivroDialog"
import { ExportImportDialog } from "./ExportImportDialog"

function formatarBRL(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

const OPCOES_ORDEM = [
  { value: "criado_em_desc", label: "Mais recentes" },
  { value: "titulo_asc", label: "Título (A-Z)" },
  { value: "preco_desc", label: "Preço (maior)" },
  { value: "preco_asc", label: "Preço (menor)" },
]

export function Acervo() {
  const [buscaInput, setBuscaInput] = useState("")
  const [busca, setBusca] = useState("")
  const [ordenar, setOrdenar] = useState("criado_em_desc")
  const [editando, setEditando] = useState<Livro | null>(null)
  const [excluindo, setExcluindo] = useState<Livro | null>(null)
  const [exportOpen, setExportOpen] = useState(false)

  useEffect(() => {
    const id = setTimeout(() => setBusca(buscaInput), 150)
    return () => clearTimeout(id)
  }, [buscaInput])

  const { data: livros, isLoading } = useQuery({
    queryKey: ["livros", { busca, ordenar }],
    queryFn: () => api.listarLivros({ busca: busca || undefined, ordenar }),
  })

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain p-4">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Buscar por ISBN, título, autor ou editora…"
            value={buscaInput}
            onChange={(e) => setBuscaInput(e.target.value)}
          />
        </div>
        <Select value={ordenar} onValueChange={setOrdenar}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OPCOES_ORDEM.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setExportOpen(true)}>
          <Upload className="size-4" />
          Exportar / Importar
        </Button>
        </div>

        <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-14"></TableHead>
              <TableHead>Edição</TableHead>
              <TableHead>ISBN</TableHead>
              <TableHead>Autor</TableHead>
              <TableHead>Preço</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-center">Qtd</TableHead>
              <TableHead className="w-20"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Carregando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && livros?.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  Nenhum livro encontrado
                </TableCell>
              </TableRow>
            )}
            {livros?.map((livro) => (
              <TableRow key={livro.id}>
                <TableCell>
                  <div className="flex h-14 w-10 items-center justify-center overflow-hidden rounded bg-muted text-muted-foreground">
                    {livro.capa_path && (
                      <img
                        src={`/${livro.capa_path}`}
                        alt={`Capa de ${livro.titulo}`}
                        className="h-full w-full object-cover"
                      />
                    )}
                    {!livro.capa_path && <ImageOff className="size-4" aria-label="Sem capa" />}
                  </div>
                </TableCell>
                <TableCell className="max-w-[240px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate font-medium">{livro.titulo}</p>
                    <Badge variant={livro.tipo === "livro" ? "outline" : "secondary"}>
                      {ROTULOS_TIPO[livro.tipo]}
                    </Badge>
                  </div>
                  {detalhesDaEdicao(livro) && (
                    <p className="truncate text-xs text-muted-foreground">
                      {detalhesDaEdicao(livro)}
                    </p>
                  )}
                  {livro.subtitulo && (
                    <p className="truncate text-xs text-muted-foreground">
                      {livro.subtitulo}
                    </p>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                  {livro.isbn || "—"}
                </TableCell>
                <TableCell className="max-w-[160px] truncate">
                  {livro.autores.join(", ") || "—"}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatarBRL(livro.preco)}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{livro.estado_conservacao}</Badge>
                </TableCell>
                <TableCell className="text-center tabular-nums">
                  {livro.quantidade}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setEditando(livro)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setExcluindo(livro)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>

        <EditarLivroDialog livro={editando} onClose={() => setEditando(null)} />
        <ExcluirLivroDialog livro={excluindo} onClose={() => setExcluindo(null)} />
        <ExportImportDialog open={exportOpen} onOpenChange={setExportOpen} />
      </div>
    </div>
  )
}
