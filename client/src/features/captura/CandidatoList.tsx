import { Badge } from "@/components/ui/badge"
import type { CandidatoLivro } from "@/lib/types"

interface CandidatoListProps {
  candidatos: CandidatoLivro[]
  onSelecionar: (candidato: CandidatoLivro) => void
}

const ROTULO_FONTE: Record<CandidatoLivro["fonte"], string> = {
  google_books: "Google Books",
  anilist: "Mangá (AniList)",
  catalogo_local: "Já no acervo",
}

export function CandidatoList({ candidatos, onSelecionar }: CandidatoListProps) {
  return (
    <div className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border bg-popover shadow-md">
      {candidatos.map((c, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSelecionar(c)}
          className="flex items-start gap-3 p-2 text-left hover:bg-accent"
        >
          <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-muted">
            {(c.capa_url || c.capa_path) && (
              <img
                src={c.capa_url ?? `/${c.capa_path}`}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{c.titulo}</p>
            {c.subtitulo && (
              <p className="truncate text-xs text-muted-foreground">
                {c.subtitulo}
              </p>
            )}
            <p className="truncate text-xs text-muted-foreground">
              {c.autores.join(", ") || "Autor desconhecido"}
            </p>
            <Badge
              variant={c.fonte === "catalogo_local" ? "secondary" : "outline"}
              className="mt-1 text-[10px]"
            >
              {ROTULO_FONTE[c.fonte]}
            </Badge>
          </div>
        </button>
      ))}
    </div>
  )
}
