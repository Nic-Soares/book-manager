import { useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import type { Livro } from "@/lib/types"
import { LivroForm } from "@/features/captura/LivroForm"
import type { FormValues } from "@/features/captura/types"

interface EditarLivroDialogProps {
  livro: Livro | null
  onClose: () => void
}

export function EditarLivroDialog({ livro, onClose }: EditarLivroDialogProps) {
  const [valores, setValores] = useState<FormValues | null>(null)
  const queryClient = useQueryClient()
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (livro) {
      const { id: _id, criado_em: _criado_em, ...resto } = livro
      setValores(resto)
    } else {
      setValores(null)
    }
  }, [livro])

  const atualizarMutation = useMutation({
    mutationFn: (dados: FormValues) => {
      if (!livro) throw new Error("nenhum livro selecionado")
      return api.atualizarLivro(livro.id, dados)
    },
    onSuccess: () => {
      toast.success("Livro atualizado")
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
      onClose()
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar")
    },
  })

  const trocarCapaMutation = useMutation({
    mutationFn: (arquivo: File) => {
      if (!livro) throw new Error("nenhum livro selecionado")
      return api.trocarCapa(livro.id, arquivo)
    },
    onSuccess: (atualizado) => {
      setValores((v) => v && { ...v, capa_path: atualizado.capa_path })
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      toast.success("Capa atualizada")
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao trocar capa")
    },
  })

  return (
    <Dialog open={!!livro} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Editar livro</DialogTitle>
        </DialogHeader>
        {valores && (
          <LivroForm
            valores={valores}
            onChange={(patch) => setValores((v) => v && { ...v, ...patch })}
            onSalvar={() => atualizarMutation.mutate(valores)}
            onCancelar={onClose}
            onTrocarCapa={(arquivo) => trocarCapaMutation.mutateAsync(arquivo)}
            naoEncontrado={false}
            salvando={atualizarMutation.isPending}
            buscandoIsbn={false}
            buscandoTitulo={false}
            candidatosTitulo={null}
            onSelecionarCandidatoTitulo={() => {}}
            cameraAberta={false}
            cameraDisponivel={false}
            onAbrirCamera={() => {}}
            onFecharCamera={() => {}}
            erroCamera={null}
            videoRef={videoRef}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
