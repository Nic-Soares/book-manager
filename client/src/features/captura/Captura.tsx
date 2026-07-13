import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { api } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Library } from "lucide-react"
import { LivroForm } from "./LivroForm"
import { RecentList } from "./RecentList"
import { useCaptura } from "./useCaptura"

function formatarBRL(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export function Captura() {
  const {
    erroCamera,
    cameraAberta,
    valores,
    duplicado,
    naoEncontrado,
    buscandoIsbn,
    buscandoTitulo,
    candidatosTitulo,
    videoRef,
    precoRef,
    onChange,
    salvar,
    cancelar,
    selecionarCandidatoTitulo,
    selecionarArquivoCapa,
    abrirCamera,
    fecharCamera,
    salvando,
  } = useCaptura()

  const { data: stats } = useQuery({
    queryKey: ["estatisticas"],
    queryFn: api.estatisticas,
  })

  return (
    <div className="grid h-full min-h-0 grid-cols-1 grid-rows-2 lg:grid-cols-[420px_1fr] lg:grid-rows-1">
      <div className="min-h-0 overflow-y-auto overscroll-contain border-r p-4">
        <Card>
          <CardContent className="pt-0">
            <LivroForm
              ref={precoRef}
              valores={valores}
              onChange={onChange}
              onSalvar={salvar}
              onCancelar={cancelar}
              onTrocarCapa={selecionarArquivoCapa}
              duplicado={duplicado}
              naoEncontrado={naoEncontrado}
              salvando={salvando}
              buscandoIsbn={buscandoIsbn}
              buscandoTitulo={buscandoTitulo}
              candidatosTitulo={candidatosTitulo}
              onSelecionarCandidatoTitulo={selecionarCandidatoTitulo}
              cameraAberta={cameraAberta}
              onAbrirCamera={abrirCamera}
              onFecharCamera={fecharCamera}
              erroCamera={erroCamera}
              videoRef={videoRef}
            />
          </CardContent>
        </Card>
      </div>

      <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain p-4">
        <div className="mb-4 flex items-center justify-between gap-4">
          <div className="flex gap-6 text-sm">
            <span>
              Total:{" "}
              <strong className="tabular-nums">
                {stats?.total_itens ?? 0}
              </strong>
            </span>
            <span>
              Valor:{" "}
              <strong className="tabular-nums">
                {formatarBRL(stats?.valor_total ?? 0)}
              </strong>
            </span>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/acervo">
              <Library className="size-4" />
              Ver acervo completo
            </Link>
          </Button>
        </div>

        <h2 className="mb-2 text-sm font-medium text-muted-foreground">
          Cadastrados recentemente
        </h2>
        <RecentList />
      </div>
    </div>
  )
}
