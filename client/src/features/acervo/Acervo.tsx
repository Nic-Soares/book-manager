import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Minus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react"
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

const ITENS_POR_PAGINA = 50

export function Acervo() {
  const queryClient = useQueryClient()
  const [buscaInput, setBuscaInput] = useState("")
  const [busca, setBusca] = useState("")
  const [ordenar, setOrdenar] = useState("criado_em_desc")
  const [pagina, setPagina] = useState(0)
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set())
  const [editando, setEditando] = useState<Livro | null>(null)
  const [excluindo, setExcluindo] = useState<Livro | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [confirmacao, setConfirmacao] = useState("")
  const [exclusaoEmMassa, setExclusaoEmMassa] = useState<
    "selecionados" | "todos" | null
  >(null)

  useEffect(() => {
    const id = setTimeout(() => {
      setBusca(buscaInput)
      setPagina(0)
    }, 150)
    return () => clearTimeout(id)
  }, [buscaInput])

  const { data: paginaLivros, isLoading } = useQuery({
    queryKey: ["livros", { busca, ordenar, pagina }],
    queryFn: () => api.listarPaginaLivros({
      busca: busca || undefined,
      ordenar,
      limite: ITENS_POR_PAGINA,
      deslocamento: pagina * ITENS_POR_PAGINA,
    }),
  })
  const { data: estatisticas } = useQuery({
    queryKey: ["estatisticas"],
    queryFn: api.estatisticas,
  })

  const livros = paginaLivros?.itens
  const total = paginaLivros?.total ?? 0
  const totalPaginas = Math.max(1, Math.ceil(total / ITENS_POR_PAGINA))
  const inicioPagina = total === 0 ? 0 : pagina * ITENS_POR_PAGINA + 1
  const fimPagina = Math.min((pagina + 1) * ITENS_POR_PAGINA, total)
  const idsVisiveis = livros?.map((livro) => livro.id) ?? []
  const todosSelecionados = idsVisiveis.length > 0 &&
    idsVisiveis.every((id) => selecionados.has(id))
  const quantidadeSelecionada = selecionados.size
  const idsParaExcluir = exclusaoEmMassa === "todos"
    ? idsVisiveis
    : [...selecionados]

  useEffect(() => {
    const idsAtuais = new Set(livros?.map((livro) => livro.id) ?? [])
    setSelecionados((atuais) => {
      const proximos = new Set([...atuais].filter((id) => idsAtuais.has(id)))
      return proximos.size === atuais.size ? atuais : proximos
    })
  }, [livros])

  useEffect(() => {
    if (paginaLivros && pagina >= totalPaginas) setPagina(totalPaginas - 1)
  }, [pagina, paginaLivros, totalPaginas])

  const excluirLoteMutation = useMutation({
    mutationFn: (ids: number[]) => api.excluirLivros(ids),
    onSuccess: (resultado) => {
      toast.success(
        resultado.excluidos.length === 1
          ? "Livro excluído"
          : `${resultado.excluidos.length} livros excluídos`,
      )
      setSelecionados(new Set())
      setExclusaoEmMassa(null)
      setConfirmacao("")
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir livros")
    },
  })

  const ajustarQuantidadeMutation = useMutation({
    mutationFn: ({ id, quantidade }: { id: number; quantidade: number }) =>
      api.atualizarLivro(id, { quantidade }),
    onMutate: async ({ id, quantidade }) => {
      await queryClient.cancelQueries({ queryKey: ["livros"] })
      const anteriores = queryClient.getQueriesData<Livro[]>({
        queryKey: ["livros"],
      })
      queryClient.setQueriesData<Livro[]>({ queryKey: ["livros"] }, (atuais) =>
        atuais?.map((livro) =>
          livro.id === id ? { ...livro, quantidade } : livro
        )
      )
      return { anteriores }
    },
    onError: (err, _variaveis, contexto) => {
      contexto?.anteriores.forEach(([chave, dados]) => {
        queryClient.setQueryData(chave, dados)
      })
      toast.error(err instanceof Error ? err.message : "Erro ao ajustar quantidade")
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
    },
  })

  function alternarSelecao(id: number, marcado: boolean) {
    setSelecionados((atuais) => {
      const proximos = new Set(atuais)
      if (marcado) proximos.add(id)
      else proximos.delete(id)
      return proximos
    })
  }

  function alternarTodos(marcado: boolean) {
    setSelecionados(marcado ? new Set(idsVisiveis) : new Set())
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain p-4">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Acervo</h1>
            <p className="text-sm text-muted-foreground">
              Gerencie os livros cadastrados e seu estoque.
            </p>
          </div>
          <dl className="flex overflow-hidden rounded-lg border bg-card shadow-xs">
            <div className="px-4 py-2">
              <dt className="text-xs font-medium text-muted-foreground">Total</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {estatisticas?.total_itens ?? 0}
              </dd>
            </div>
            <div className="border-l px-4 py-2">
              <dt className="text-xs font-medium text-muted-foreground">Valor em estoque</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {formatarBRL(estatisticas?.valor_total ?? 0)}
              </dd>
            </div>
          </dl>
        </div>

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
        <Select
          value={ordenar}
          onValueChange={(valor) => {
            setOrdenar(valor)
            setPagina(0)
          }}
        >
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
        <Button
          variant="destructive"
          disabled={idsVisiveis.length === 0}
          onClick={() => setExclusaoEmMassa("todos")}
        >
          <Trash2 className="size-4" />
          Excluir tudo
        </Button>
        </div>

        {quantidadeSelecionada > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
            <span className="text-sm font-medium">
              {quantidadeSelecionada} selecionado{quantidadeSelecionada === 1 ? "" : "s"}
            </span>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setExclusaoEmMassa("selecionados")}
            >
              <Trash2 className="size-4" />
              Excluir selecionados
            </Button>
          </div>
        )}

        <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={todosSelecionados}
                  onCheckedChange={(marcado) => alternarTodos(marcado === true)}
                  aria-label="Selecionar todos os livros desta página"
                />
              </TableHead>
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
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Carregando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && livros?.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-center text-muted-foreground">
                  Nenhum livro encontrado
                </TableCell>
              </TableRow>
            )}
            {livros?.map((livro) => (
              <TableRow key={livro.id}>
                <TableCell>
                  <Checkbox
                    checked={selecionados.has(livro.id)}
                    onCheckedChange={(marcado) =>
                      alternarSelecao(livro.id, marcado === true)}
                    aria-label={`Selecionar ${livro.titulo}`}
                  />
                </TableCell>
                <TableCell>
                  <div
                    className={livro.variante_capa
                      ? "rounded-md bg-gradient-to-br from-amber-300 via-fuchsia-300 to-cyan-300 p-px shadow-[0_0_12px_rgba(251,191,36,0.55)] dark:from-amber-200 dark:via-fuchsia-300 dark:to-cyan-200"
                      : ""}
                  >
                    <div className="flex h-14 w-10 items-center justify-center overflow-hidden rounded-[5px] bg-muted text-muted-foreground">
                      {livro.capa_path && (
                        <img
                          src={`/${livro.capa_path}`}
                          alt={`Capa de ${livro.titulo}`}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {!livro.capa_path && <ImageOff className="size-4" aria-label="Sem capa" />}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="max-w-[240px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate font-medium">{livro.titulo}</p>
                    <Badge variant={livro.tipo === "livro" ? "outline" : "secondary"}>
                      {ROTULOS_TIPO[livro.tipo]}
                    </Badge>
                    {livro.variante_capa && (
                      <Badge
                        variant="outline"
                        className="shrink-0 border-amber-400/70 bg-amber-400/10 text-amber-700 dark:text-amber-300"
                        title={livro.variante_capa}
                      >
                        <Sparkles className="size-3" />
                        Capa variante
                      </Badge>
                    )}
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
                <TableCell className="text-center">
                  <div className="inline-flex items-center rounded-md border bg-background">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      disabled={livro.quantidade === 1}
                      onClick={() => ajustarQuantidadeMutation.mutate({
                        id: livro.id,
                        quantidade: livro.quantidade - 1,
                      })}
                      aria-label={`Diminuir quantidade de ${livro.titulo}`}
                    >
                      <Minus className="size-3" />
                    </Button>
                    <span className="min-w-8 px-1 text-center text-sm tabular-nums">
                      {livro.quantidade}
                    </span>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      disabled={livro.quantidade === 999}
                      onClick={() => ajustarQuantidadeMutation.mutate({
                        id: livro.id,
                        quantidade: livro.quantidade + 1,
                      })}
                      aria-label={`Aumentar quantidade de ${livro.titulo}`}
                    >
                      <Plus className="size-3" />
                    </Button>
                  </div>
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

        {paginaLivros && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Mostrando {inicioPagina}–{fimPagina} de {total} livro{total === 1 ? "" : "s"}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={pagina === 0}
                onClick={() => setPagina((atual) => atual - 1)}
              >
                <ChevronLeft className="size-4" />
                Anterior
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">
                Página {pagina + 1} de {totalPaginas}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={pagina >= totalPaginas - 1}
                onClick={() => setPagina((atual) => atual + 1)}
              >
                Próxima
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}

        <EditarLivroDialog livro={editando} onClose={() => setEditando(null)} />
        <ExcluirLivroDialog livro={excluindo} onClose={() => setExcluindo(null)} />
        <ExportImportDialog open={exportOpen} onOpenChange={setExportOpen} />
        <Dialog
          open={exclusaoEmMassa !== null}
          onOpenChange={(open) => {
            if (!open && !excluirLoteMutation.isPending) {
              setExclusaoEmMassa(null)
              setConfirmacao("")
            }
          }}
        >
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>
                {exclusaoEmMassa === "todos" ? "Excluir todos os livros visíveis" : "Excluir livros selecionados"}
              </DialogTitle>
              <DialogDescription>
                {exclusaoEmMassa === "todos"
                  ? `Isso excluirá ${idsParaExcluir.length} livro${idsParaExcluir.length === 1 ? "" : "s"} exibido${idsParaExcluir.length === 1 ? "" : "s"} nesta página. Esta ação não pode ser desfeita.`
                  : `Tem certeza que deseja excluir ${idsParaExcluir.length} livro${idsParaExcluir.length === 1 ? "" : "s"} selecionado${idsParaExcluir.length === 1 ? "" : "s"}? Esta ação não pode ser desfeita.`}
              </DialogDescription>
            </DialogHeader>
            {exclusaoEmMassa === "todos" && (
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="confirmar-exclusao">
                  Digite <strong>confirmar</strong> para continuar
                </label>
                <Input
                  id="confirmar-exclusao"
                  value={confirmacao}
                  onChange={(event) => setConfirmacao(event.target.value)}
                  autoComplete="off"
                />
              </div>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                disabled={excluirLoteMutation.isPending}
                onClick={() => {
                  setExclusaoEmMassa(null)
                  setConfirmacao("")
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={
                  excluirLoteMutation.isPending || idsParaExcluir.length === 0 ||
                  (exclusaoEmMassa === "todos" && confirmacao.trim().toLowerCase() !== "confirmar")
                }
                onClick={() => excluirLoteMutation.mutate(idsParaExcluir)}
              >
                Excluir
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}
