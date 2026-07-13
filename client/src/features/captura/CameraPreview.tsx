import { forwardRef } from "react"
import { CameraOff } from "lucide-react"
import { cn } from "@/lib/utils"

interface CameraPreviewProps {
  ativa: boolean
  erro: string | null
  desativada: boolean
  congelada: boolean
}

export const CameraPreview = forwardRef<HTMLVideoElement, CameraPreviewProps>(
  function CameraPreview({ ativa, erro, desativada, congelada }, ref) {
    return (
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-black">
        <video
          ref={ref}
          className={cn(
            "h-full w-full object-cover",
            congelada && "opacity-60",
          )}
          muted
          playsInline
        />
        {ativa && !erro && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-px w-[70%] bg-red-500/80 shadow-[0_0_6px_rgba(239,68,68,0.8)]" />
          </div>
        )}
        {!ativa && !erro && !desativada && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-white/60">
            Iniciando câmera…
          </div>
        )}
        {desativada && !erro && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background px-4 text-center">
            <CameraOff className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Câmera desativada</p>
            <p className="text-xs text-muted-foreground">
              Você ainda pode buscar pelo campo abaixo.
            </p>
          </div>
        )}
        {erro && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background text-center px-4">
            <CameraOff className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{erro}</p>
            <p className="text-xs text-muted-foreground">
              Use o campo de digitação manual abaixo.
            </p>
          </div>
        )}
      </div>
    )
  },
)
