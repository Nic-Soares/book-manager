import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"
import { api } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Camera, CameraOff, Library, Search, Type } from "lucide-react"
import { CameraPreview } from "./CameraPreview"
import { LivroForm } from "./LivroForm"
import { CandidatoList } from "./CandidatoList"
import { RecentList } from "./RecentList"
import { useCaptura } from "./useCaptura"

function formatarBRL(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export function Captura() {
  const {
    estado,
    erroCamera,
    cameraHabilitada,
    cameraConfigurada,
    valores,
    duplicado,
    naoEncontrado,
    manualValue,
    setManualValue,
    modoBusca,
    setModoBusca,
    candidatos,
    videoRef,
    precoRef,
    manualRef,
    onChange,
    salvar,
    cancelar,
    enviarManual,
    selecionarCandidato,
    selecionarArquivoCapa,
    alternarCamera,
    salvando,
  } = useCaptura()

  const { data: stats } = useQuery({
    queryKey: ["estatisticas"],
    queryFn: api.estatisticas,
  })

  const modoAtivo = estado === "aguardando"

  return (
    <div className="grid h-full min-h-0 grid-cols-1 grid-rows-2 lg:grid-cols-[420px_1fr] lg:grid-rows-1">
      <div className="min-h-0 overflow-y-auto overscroll-contain border-r p-4">
        <Card>
          <CardContent className="flex flex-col gap-4 pt-0">
            <CameraPreview
              ref={videoRef}
              ativa={cameraHabilitada && estado === "aguardando" && !erroCamera}
              erro={erroCamera}
              desativada={cameraHabilitada === false}
              congelada={estado !== "aguardando"}
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={alternarCamera}
              disabled={!cameraConfigurada}
            >
              {cameraHabilitada ? <CameraOff className="size-4" /> : <Camera className="size-4" />}
              {cameraHabilitada ? "Desativar câmera" : "Ativar câmera"}
            </Button>

            <div className="flex gap-1 rounded-md bg-muted p-1 text-sm">
              <button
                type="button"
                disabled={!modoAtivo}
                onClick={() => setModoBusca("isbn")}
                className={cn(
                  "flex-1 rounded px-2 py-1 transition-colors",
                  modoBusca === "isbn"
                    ? "bg-background shadow-sm font-medium"
                    : "text-muted-foreground",
                )}
              >
                ISBN / código
              </button>
              <button
                type="button"
                disabled={!modoAtivo}
                onClick={() => setModoBusca("titulo")}
                className={cn(
                  "flex-1 rounded px-2 py-1 transition-colors",
                  modoBusca === "titulo"
                    ? "bg-background shadow-sm font-medium"
                    : "text-muted-foreground",
                )}
              >
                Buscar por título
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                enviarManual()
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                {modoBusca === "isbn"
                  ? (
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  )
                  : (
                    <Type className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  )}
                <Input
                  ref={manualRef}
                  className="pl-9"
                  placeholder={modoBusca === "isbn"
                    ? "Digite o ISBN/EAN e pressione Enter"
                    : "Digite o título e pressione Enter"}
                  value={manualValue}
                  onChange={(e) => setManualValue(e.target.value)}
                  disabled={!modoAtivo}
                />
              </div>
              <Button type="submit" variant="secondary" disabled={!modoAtivo}>
                Buscar
              </Button>
            </form>

            {estado === "buscando" && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Consultando metadados…
              </p>
            )}

            {estado === "selecionando" && candidatos && (
              <CandidatoList
                candidatos={candidatos}
                onSelecionar={selecionarCandidato}
                onCancelar={cancelar}
              />
            )}

            {(estado === "revisao" || estado === "salvando") && (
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
              />
            )}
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
