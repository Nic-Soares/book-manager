import { forwardRef, useEffect, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ESTADOS_CONSERVACAO } from "@/lib/types"
import type { EstadoConservacao, LookupResult } from "@/lib/types"
import type { FormValues } from "./types"
import { AlertTriangle, BookX, ImageOff, ImageUp } from "lucide-react"

interface LivroFormProps {
  valores: FormValues
  onChange: (patch: Partial<FormValues>) => void
  onSalvar: () => void
  onCancelar: () => void
  onTrocarCapa?: (arquivo: File) => void | Promise<unknown>
  duplicado?: LookupResult["duplicado"]
  naoEncontrado: boolean
  salvando: boolean
}

export const LivroForm = forwardRef<HTMLInputElement, LivroFormProps>(
  function LivroForm(
    {
      valores,
      onChange,
      onSalvar,
      onCancelar,
      onTrocarCapa,
      duplicado,
      naoEncontrado,
      salvando,
    },
    precoRef,
  ) {
    const formRef = useRef<HTMLFormElement>(null)
    const arquivoCapaRef = useRef<HTMLInputElement>(null)
    const [previewLocal, setPreviewLocal] = useState<string | null>(null)

    useEffect(() => {
      return () => {
        if (previewLocal) URL.revokeObjectURL(previewLocal)
      }
    }, [previewLocal])

    useEffect(() => {
      function onKeyDown(e: KeyboardEvent) {
        if (e.key === "Escape") {
          e.preventDefault()
          onCancelar()
        }
      }
      const el = formRef.current
      el?.addEventListener("keydown", onKeyDown)
      return () => el?.removeEventListener("keydown", onKeyDown)
    }, [onCancelar])

    return (
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault()
          onSalvar()
        }}
        className="flex flex-col gap-3"
      >
        {naoEncontrado && (
          <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
            <BookX className="size-4 shrink-0" />
            ISBN não encontrado nas fontes — preencha manualmente.
          </div>
        )}

        {duplicado && (
          <div className="flex items-center gap-2 rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-xs text-blue-600 dark:text-blue-400">
            <AlertTriangle className="size-4 shrink-0" />
            Já cadastrado {duplicado.quantidade_existente}x
          </div>
        )}

        <div className="flex flex-col items-center gap-2">
          {previewLocal || valores.capa_path
            ? (
              <img
                src={previewLocal ?? `/${valores.capa_path}`}
                alt="Capa do livro"
                className="h-40 w-auto rounded-md border object-cover shadow-sm"
              />
            )
            : (
              <div className="flex h-40 w-28 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-muted-foreground">
                <ImageOff className="size-5" />
                <span className="text-[11px]">Sem capa</span>
              </div>
            )}

          {onTrocarCapa && (
            <>
              <input
                ref={arquivoCapaRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const arquivo = e.target.files?.[0]
                  if (!arquivo) return
                  setPreviewLocal((atual) => {
                    if (atual) URL.revokeObjectURL(atual)
                    return URL.createObjectURL(arquivo)
                  })
                  try {
                    await onTrocarCapa(arquivo)
                  } catch {
                    setPreviewLocal(null)
                  }
                  e.target.value = ""
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => arquivoCapaRef.current?.click()}
              >
                <ImageUp className="size-4" />
                {valores.capa_path || previewLocal ? "Trocar capa" : "Adicionar capa"}
              </Button>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="tipo">Tipo</Label>
            <Select
              value={valores.tipo}
              onValueChange={(tipo) =>
                onChange({ tipo: tipo as FormValues["tipo"] })}
            >
              <SelectTrigger id="tipo" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="livro">Livro</SelectItem>
                <SelectItem value="manga">Mangá</SelectItem>
                <SelectItem value="hq">HQ</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="isbn">ISBN</Label>
            <Input
              id="isbn"
              value={valores.isbn ?? ""}
              onChange={(e) => onChange({ isbn: e.target.value })}
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="titulo">Título</Label>
            <Input
              id="titulo"
              value={valores.titulo}
              onChange={(e) => onChange({ titulo: e.target.value })}
              required
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="subtitulo">Subtítulo</Label>
            <Input
              id="subtitulo"
              value={valores.subtitulo ?? ""}
              onChange={(e) => onChange({ subtitulo: e.target.value || null })}
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="autores">Autor(es)</Label>
            <Input
              id="autores"
              placeholder="separados por vírgula"
              value={valores.autores.join(", ")}
              onChange={(e) =>
                onChange({
                  autores: e.target.value
                    .split(",")
                    .map((a) => a.trim())
                    .filter(Boolean),
                })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="editora">Editora</Label>
            <Input
              id="editora"
              value={valores.editora ?? ""}
              onChange={(e) => onChange({ editora: e.target.value || null })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="idioma">Idioma</Label>
            <Input
              id="idioma"
              value={valores.idioma ?? ""}
              onChange={(e) => onChange({ idioma: e.target.value || null })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="ano">Ano</Label>
            <Input
              id="ano"
              type="number"
              value={valores.ano_publicacao ?? ""}
              onChange={(e) =>
                onChange({
                  ano_publicacao: e.target.value
                    ? Number(e.target.value)
                    : null,
                })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="paginas">Páginas</Label>
            <Input
              id="paginas"
              type="number"
              value={valores.paginas ?? ""}
              onChange={(e) =>
                onChange({
                  paginas: e.target.value ? Number(e.target.value) : null,
                })}
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="categorias">Categorias</Label>
            <Input
              id="categorias"
              placeholder="ex.: Light Novel, fantasia"
              value={valores.categorias.join(", ")}
              onChange={(e) =>
                onChange({
                  categorias: e.target.value
                    .split(",")
                    .map((c) => c.trim())
                    .filter(Boolean),
                })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="serie">Série</Label>
            <Input
              id="serie"
              value={valores.serie ?? ""}
              onChange={(e) => onChange({ serie: e.target.value || null })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="volume">Volume</Label>
            <Input
              id="volume"
              value={valores.volume ?? ""}
              onChange={(e) => onChange({ volume: e.target.value || null })}
            />
          </div>

          <div className="border-t col-span-2 my-1" />

          <div className="flex flex-col gap-1">
            <Label htmlFor="preco">Preço de venda</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                R$
              </span>
              <Input
                id="preco"
                ref={precoRef}
                type="number"
                step="0.01"
                min="0"
                className="pl-9"
                value={valores.preco}
                onChange={(e) => onChange({ preco: Number(e.target.value) })}
                required
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="quantidade">Quantidade</Label>
            <Input
              id="quantidade"
              type="number"
              min="1"
              step="1"
              value={valores.quantidade}
              onChange={(e) =>
                onChange({ quantidade: Number(e.target.value) || 1 })}
              required
            />
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="estado">Estado de conservação</Label>
            <Select
              value={valores.estado_conservacao}
              onValueChange={(v) =>
                onChange({ estado_conservacao: v as EstadoConservacao })}
            >
              <SelectTrigger id="estado" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ESTADOS_CONSERVACAO.map((estado) => (
                  <SelectItem key={estado} value={estado}>
                    {estado}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-2 flex flex-col gap-1">
            <Label htmlFor="observacoes">Observações</Label>
            <Textarea
              id="observacoes"
              rows={2}
              value={valores.observacoes ?? ""}
              onChange={(e) =>
                onChange({ observacoes: e.target.value || null })}
            />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button type="submit" className="flex-1" disabled={salvando}>
            {salvando ? "Salvando…" : "Salvar (Enter)"}
          </Button>
          <Button type="button" variant="outline" onClick={onCancelar}>
            Cancelar (Esc)
          </Button>
        </div>
      </form>
    )
  },
)
