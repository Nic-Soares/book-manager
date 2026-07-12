import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import type { Livro } from "@/lib/types"

interface ExcluirLivroDialogProps {
  livro: Livro | null
  onClose: () => void
}

export function ExcluirLivroDialog(
  { livro, onClose }: ExcluirLivroDialogProps,
) {
  const queryClient = useQueryClient()

  const excluirMutation = useMutation({
    mutationFn: (id: number) => api.excluirLivro(id),
    onSuccess: () => {
      toast.success("Livro excluído")
      queryClient.invalidateQueries({ queryKey: ["livros"] })
      queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
      onClose()
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir")
    },
  })

  return (
    <Dialog open={!!livro} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Excluir livro</DialogTitle>
          <DialogDescription>
            Tem certeza que deseja excluir{" "}
            <strong>{livro?.titulo}</strong>? Esta ação não pode ser desfeita.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={excluirMutation.isPending}
            onClick={() => livro && excluirMutation.mutate(livro.id)}
          >
            Excluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
