import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api } from "@/lib/api"
import { COLUNAS_EXPORTAVEIS, type ColunaExportavel, type FormatoExportacao } from "@/lib/types"
import { Download, FileUp } from "lucide-react"

const ROTULOS_COLUNAS: Record<ColunaExportavel, string> = {
  tipo: "Tipo",
  isbn: "ISBN",
  titulo: "Título",
  subtitulo: "Subtítulo",
  autores: "Autor(es)",
  editora: "Editora",
  ano_publicacao: "Ano",
  paginas: "Páginas",
  idioma: "Idioma",
  categorias: "Categorias",
  capa_path: "Capa (caminho)",
  variante_capa: "Variante de capa",
  preco: "Preço",
  quantidade: "Quantidade",
  estado_conservacao: "Estado de conservação",
  observacoes: "Observações",
  fonte: "Fonte dos metadados",
  external_id: "ID externo",
  serie: "Série",
  volume: "Volume",
  criado_em: "Data de cadastro",
}

const CHAVE_FORMATO = "export_formato_default"
const CHAVE_COLUNAS = "export_colunas_default"

interface ExportImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ExportImportDialog(
  { open, onOpenChange }: ExportImportDialogProps,
) {
  const queryClient = useQueryClient()
  const [formato, setFormato] = useState<FormatoExportacao>("csv")
  const [colunas, setColunas] = useState<ColunaExportavel[]>([
    ...COLUNAS_EXPORTAVEIS,
  ])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const { data: configFormato } = useQuery({
    queryKey: ["config", CHAVE_FORMATO],
    queryFn: () => api.configGet(CHAVE_FORMATO),
    enabled: open,
  })
  const { data: configColunas } = useQuery({
    queryKey: ["config", CHAVE_COLUNAS],
    queryFn: () => api.configGet(CHAVE_COLUNAS),
    enabled: open,
  })

  useEffect(() => {
    if (configFormato?.valor === "csv" || configFormato?.valor === "xlsx") {
      setFormato(configFormato.valor)
    }
  }, [configFormato])

  useEffect(() => {
    if (configColunas?.valor) {
      try {
        const salvas = JSON.parse(configColunas.valor) as string[]
        const validas = salvas.filter((c): c is ColunaExportavel =>
          (COLUNAS_EXPORTAVEIS as readonly string[]).includes(c)
        )
        if (validas.length > 0) setColunas(validas)
      } catch {
        // ignora config corrompida, mantém default
      }
    }
  }, [configColunas])

  function alternarColuna(coluna: ColunaExportavel) {
    setColunas((atual) =>
      atual.includes(coluna)
        ? atual.filter((c) => c !== coluna)
        : [...atual, coluna]
    )
  }

  function exportar() {
    if (colunas.length === 0) {
      toast.error("Selecione ao menos uma coluna")
      return
    }
    api.configSet(CHAVE_FORMATO, formato).catch(() => {})
    api.configSet(CHAVE_COLUNAS, JSON.stringify(colunas)).catch(() => {})
    const url = api.exportarUrl(formato, colunas)
    const a = document.createElement("a")
    a.href = url
    a.download = ""
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const importarMutation = useMutation({
    mutationFn: (file: File) => api.importarCsv(file),
    onSuccess: (resultado) => {
      const partes: string[] = []
      if (resultado.criados > 0) partes.push(`${resultado.criados} novo(s)`)
      if (resultado.atualizados > 0) {
        partes.push(`${resultado.atualizados} com quantidade atualizada`)
      }
      toast.success(
        partes.length > 0
          ? `Importação concluída: ${partes.join(", ")}`
          : "Nenhum livro importado",
      )
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
      if (fileInputRef.current) fileInputRef.current.value = ""
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao importar")
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Exportar / Importar</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="exportar">
          <TabsList className="w-full">
            <TabsTrigger value="exportar" className="flex-1">
              Exportar
            </TabsTrigger>
            <TabsTrigger value="importar" className="flex-1">
              Importar
            </TabsTrigger>
          </TabsList>

          <TabsContent value="exportar" className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label>Formato</Label>
              <Select
                value={formato}
                onValueChange={(v) => setFormato(v as FormatoExportacao)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="csv">CSV (UTF-8)</SelectItem>
                  <SelectItem value="xlsx">Excel (.xlsx)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1">
              <Label>Colunas</Label>
              <div className="grid grid-cols-2 gap-2 rounded-md border p-2">
                {COLUNAS_EXPORTAVEIS.map((coluna) => (
                  <label
                    key={coluna}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={colunas.includes(coluna)}
                      onCheckedChange={() => alternarColuna(coluna)}
                    />
                    {ROTULOS_COLUNAS[coluna]}
                  </label>
                ))}
              </div>
            </div>

            <Button onClick={exportar}>
              <Download className="size-4" />
              Exportar {formato.toUpperCase()}
            </Button>
          </TabsContent>

          <TabsContent value="importar" className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Envie um CSV estruturado (mesmo formato da exportação) para
              reconstruir ou complementar o acervo. As capas só são
              recuperadas se a pasta <code>capas/</code> correspondente
              estiver presente.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) importarMutation.mutate(file)
              }}
              className="text-sm"
            />
            <Button
              variant="outline"
              disabled={importarMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="size-4" />
              {importarMutation.isPending
                ? "Importando…"
                : "Selecionar arquivo CSV"}
            </Button>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
