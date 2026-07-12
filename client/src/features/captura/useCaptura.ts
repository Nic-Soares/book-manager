import { useCallback, useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import type { CandidatoLivro } from "@/lib/types"
import { normalizeBookCode, startScanner, type ScannerHandle } from "@/lib/barcode"
import { playBeep } from "@/lib/beep"
import {
  FORM_VAZIO,
  type EstadoCaptura,
  type FormValues,
  type ModoBusca,
} from "./types"

type Duplicado =
  | { quantidade_existente: number; localizacoes: string[] }
  | undefined

export function useCaptura() {
  const queryClient = useQueryClient()

  const [estado, setEstado] = useState<EstadoCaptura>("aguardando")
  const [erroCamera, setErroCamera] = useState<string | null>(null)
  const [valores, setValores] = useState<FormValues>(FORM_VAZIO)
  const [duplicado, setDuplicado] = useState<Duplicado>(undefined)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [manualValue, setManualValue] = useState("")
  const [modoBusca, setModoBusca] = useState<ModoBusca>("isbn")
  const [candidatos, setCandidatos] = useState<CandidatoLivro[] | null>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const precoRef = useRef<HTMLInputElement>(null)
  const manualRef = useRef<HTMLInputElement>(null)
  const scannerRef = useRef<ScannerHandle | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processandoRef = useRef(false)
  // URL remota da capa de um candidato escolhido via busca por título —
  // ainda não baixada/processada. Enviada ao salvar; o servidor resolve.
  const capaUrlPendenteRef = useRef<string | undefined>(undefined)
  // Gates whether a detected barcode is acted upon. We never stop/restart
  // the underlying zxing decoder between scans — its stop() tears down the
  // MediaStream entirely (disposeMediaStream + cleanVideoSource), which
  // would kill the camera until a full remount re-requests getUserMedia.
  const scanningPausedRef = useRef(false)

  const salvarMutation = useMutation({
    mutationFn: (dados: FormValues & { capa_url?: string }) =>
      api.criarLivro(dados),
  })

  const pausarCamera = useCallback(() => {
    scanningPausedRef.current = true
    videoRef.current?.pause()
  }, [])

  const processarCodigo = useCallback(async (codigo: string) => {
    if (processandoRef.current) return
    processandoRef.current = true
    setEstado("buscando")
    try {
      const resultado = await api.lookup(codigo)
      setDuplicado(resultado.duplicado)
      setNaoEncontrado(resultado.encontrado === false)
      setValores({
        ...FORM_VAZIO,
        tipo: "livro",
        isbn: resultado.isbn,
        titulo: resultado.titulo ?? "",
        subtitulo: resultado.subtitulo ?? null,
        autores: resultado.autores ?? [],
        editora: resultado.editora ?? null,
        ano_publicacao: resultado.ano_publicacao ?? null,
        paginas: resultado.paginas ?? null,
        idioma: resultado.idioma ?? null,
        categorias: resultado.categorias ?? [],
        capa_path: resultado.capa_path ?? null,
        fonte: resultado.fonte === "google_books" ? "google_books" : "manual",
      })
      setEstado("revisao")
    } catch {
      toast.error("Falha ao consultar metadados. Preencha manualmente.")
      setDuplicado(undefined)
      setNaoEncontrado(true)
      setValores({ ...FORM_VAZIO, isbn: codigo })
      setEstado("revisao")
    } finally {
      processandoRef.current = false
    }
  }, [])

  const onCodigoDetectado = useCallback((raw: string) => {
    if (scanningPausedRef.current) return
    const codigo = normalizeBookCode(raw)
    if (!codigo) return
    scanningPausedRef.current = true
    playBeep()
    videoRef.current?.pause()
    processarCodigo(codigo)
  }, [processarCodigo])

  const pararCamera = useCallback(() => {
    scannerRef.current?.stop()
    scannerRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  const iniciarCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play()
      setErroCamera(null)
      scanningPausedRef.current = false
      scannerRef.current = await startScanner(video, onCodigoDetectado)
    } catch {
      setErroCamera(
        "Câmera indisponível ou sem permissão de acesso.",
      )
      manualRef.current?.focus()
    }
  }, [onCodigoDetectado])

  useEffect(() => {
    iniciarCamera()
    return () => pararCamera()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (estado === "revisao") {
      const id = requestAnimationFrame(() => precoRef.current?.focus())
      return () => cancelAnimationFrame(id)
    }
    if (estado === "aguardando" && erroCamera) {
      manualRef.current?.focus()
    }
  }, [estado, erroCamera])

  const reativarLoop = useCallback(() => {
    setValores(FORM_VAZIO)
    setDuplicado(undefined)
    setNaoEncontrado(false)
    setCandidatos(null)
    setManualValue("")
    capaUrlPendenteRef.current = undefined
    setEstado("aguardando")
    if (streamRef.current && scannerRef.current) {
      scanningPausedRef.current = false
      videoRef.current?.play().catch(() => {})
    } else {
      iniciarCamera()
    }
  }, [iniciarCamera])

  const cancelar = useCallback(() => {
    if (estado === "revisao" || estado === "selecionando") reativarLoop()
  }, [estado, reativarLoop])

  useEffect(() => {
    if (estado !== "selecionando") return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault()
        cancelar()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [estado, cancelar])

  const salvar = useCallback(() => {
    if (!valores.titulo.trim()) {
      toast.error("Título é obrigatório")
      return
    }
    setEstado("salvando")
    const payload = {
      ...valores,
      isbn: valores.isbn?.trim() || null,
      capa_url: valores.capa_path ? undefined : capaUrlPendenteRef.current,
    }
    salvarMutation.mutate(payload, {
      onSuccess: () => {
        toast.success(`"${valores.titulo}" salvo`)
        queryClient.invalidateQueries({ queryKey: ["livros"] })
        queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
        reativarLoop()
      },
      onError: (err) => {
        toast.error(err instanceof Error ? err.message : "Erro ao salvar")
        setEstado("revisao")
      },
    })
  }, [valores, salvarMutation, queryClient, reativarLoop])

  const buscarTitulo = useCallback(async (query: string) => {
    const termo = query.trim()
    if (!termo) {
      toast.error("Digite um título para buscar")
      return
    }
    if (processandoRef.current) return
    processandoRef.current = true
    pausarCamera()
    setEstado("buscando")
    try {
      const resultados = await api.buscarPorTitulo(termo)
      if (resultados.length === 0) {
        toast.error(
          "Nenhum resultado encontrado — preencha manualmente",
        )
        setValores(FORM_VAZIO)
        setDuplicado(undefined)
        setNaoEncontrado(true)
        setEstado("revisao")
        return
      }
      setCandidatos(resultados)
      setEstado("selecionando")
    } catch {
      toast.error("Falha ao buscar por título")
      reativarLoop()
    } finally {
      processandoRef.current = false
    }
  }, [pausarCamera, reativarLoop])

  const selecionarCandidato = useCallback(
    async (candidato: CandidatoLivro) => {
      setValores({
        ...FORM_VAZIO,
        tipo: candidato.tipo,
        isbn: candidato.isbn ?? "",
        titulo: candidato.titulo,
        subtitulo: candidato.subtitulo ?? null,
        autores: candidato.autores,
        editora: candidato.editora ?? null,
        ano_publicacao: candidato.ano_publicacao ?? null,
        paginas: candidato.paginas ?? null,
        categorias: candidato.categorias,
        capa_path: null,
        fonte: candidato.fonte,
        external_id: candidato.external_id ?? null,
        serie: candidato.serie ?? null,
        volume: candidato.volume ?? null,
      })
      capaUrlPendenteRef.current = candidato.capa_url
      setNaoEncontrado(false)
      setCandidatos(null)

      if (candidato.isbn) {
        try {
          const dup = await api.verificarDuplicidade(candidato.isbn)
          setDuplicado(dup.quantidade_existente > 0 ? dup : undefined)
        } catch {
          setDuplicado(undefined)
        }
      } else {
        setDuplicado(undefined)
      }
      setEstado("revisao")
    },
    [],
  )

  const enviarManual = useCallback(() => {
    if (modoBusca === "titulo") {
      buscarTitulo(manualValue)
      return
    }
    const codigo = normalizeBookCode(manualValue)
    if (!codigo) {
      toast.error("Código inválido — verifique o ISBN/EAN digitado")
      return
    }
    pausarCamera()
    processarCodigo(codigo)
  }, [modoBusca, manualValue, buscarTitulo, pausarCamera, processarCodigo])

  const onChange = useCallback((patch: Partial<FormValues>) => {
    setValores((v) => ({ ...v, ...patch }))
  }, [])

  return {
    estado,
    erroCamera,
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
    salvando: estado === "salvando",
  }
}
