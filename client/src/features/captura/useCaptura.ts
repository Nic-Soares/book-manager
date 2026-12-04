import { useCallback, useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api"
import type { CandidatoLivro, LookupResult } from "@/lib/types"
import { normalizeBookCode, startScanner, type ScannerHandle } from "@/lib/barcode"
import { playBeep } from "@/lib/beep"
import { FORM_VAZIO, type EstadoCaptura, type FormValues } from "./types"

type Duplicado = LookupResult["duplicado"]

const DEBOUNCE_MS = 400
const TITULO_MIN_CHARS = 3

function aplicarFonte(
  fonte:
    | "cache"
    | "google_books"
    | "open_library"
    | "anilist"
    | "catalogo_local"
    | null
    | undefined,
  fonteOriginal: "manual" | "google_books" | "anilist" | null | undefined,
): FormValues["fonte"] {
  if (fonte === "catalogo_local") return fonteOriginal ?? "manual"
  if (fonte === "google_books" || fonte === "anilist") return fonte
  return "manual"
}

/** Aplica só os campos presentes em `patch` (undefined não sobrescreve). */
function mesclarPatch(
  atual: FormValues,
  patch: Partial<FormValues>,
): FormValues {
  const proximo = { ...atual }
  for (const chave of Object.keys(patch) as (keyof FormValues)[]) {
    const valor = patch[chave]
    if (valor !== undefined) (proximo as Record<string, unknown>)[chave] = valor
  }
  return proximo
}

export function useCaptura() {
  const queryClient = useQueryClient()

  const [estado, setEstado] = useState<EstadoCaptura>("pronto")
  const [erroCamera, setErroCamera] = useState<string | null>(null)
  const [cameraAberta, setCameraAberta] = useState(false)
  const [valores, setValores] = useState<FormValues>(FORM_VAZIO)
  const [duplicado, setDuplicado] = useState<Duplicado>(undefined)
  const [naoEncontrado, setNaoEncontrado] = useState(false)
  const [buscandoIsbn, setBuscandoIsbn] = useState(false)
  const [buscandoTitulo, setBuscandoTitulo] = useState(false)
  const [candidatosTitulo, setCandidatosTitulo] = useState<
    CandidatoLivro[] | null
  >(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const precoRef = useRef<HTMLInputElement>(null)
  const scannerRef = useRef<ScannerHandle | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const iniciandoCameraRef = useRef(false)
  const scanningPausedRef = useRef(false)

  // Evita re-disparar a busca automática pro mesmo valor que acabou de ser
  // resolvido (por lookup, seleção de candidato ou leitura de câmera).
  const isbnResolvidoRef = useRef("")
  const tituloResolvidoRef = useRef("")

  // URL remota da capa de um candidato escolhido via busca por título —
  // ainda não baixada/processada. Enviada ao salvar; o servidor resolve.
  const capaUrlPendenteRef = useRef<string | undefined>(undefined)
  // Arquivo local escolhido via "Trocar/Adicionar capa" antes do item
  // existir no servidor — não há id pra mirar o upload ainda, então fica
  // pendente e sobe logo depois que o item é criado.
  const capaArquivoPendenteRef = useRef<File | undefined>(undefined)

  const salvarMutation = useMutation({
    mutationFn: (dados: FormValues & { capa_url?: string }) =>
      api.criarLivro(dados),
  })

  const aplicarPatch = useCallback((patch: Partial<FormValues>) => {
    setValores((v) => mesclarPatch(v, patch))
  }, [])

  const focarPreco = useCallback(() => {
    requestAnimationFrame(() => precoRef.current?.focus())
  }, [])

  const buscarIsbn = useCallback(async (codigo: string) => {
    setBuscandoIsbn(true)
    try {
      const resultado = await api.lookup(codigo)
      isbnResolvidoRef.current = codigo
      setNaoEncontrado(resultado.encontrado === false)
      setDuplicado(resultado.duplicado)
      aplicarPatch({
        tipo: resultado.tipo,
        isbn: codigo,
        titulo: resultado.titulo,
        subtitulo: resultado.subtitulo,
        autores: resultado.autores,
        editora: resultado.editora,
        ano_publicacao: resultado.ano_publicacao,
        paginas: resultado.paginas,
        idioma: resultado.idioma,
        categorias: resultado.categorias,
        capa_path: resultado.capa_path,
        serie: resultado.serie,
        volume: resultado.volume,
        fonte: aplicarFonte(resultado.fonte, resultado.fonte_original),
      })
      if (resultado.encontrado !== false) focarPreco()
    } catch {
      toast.error("Falha ao consultar metadados pelo código.")
    } finally {
      setBuscandoIsbn(false)
    }
  }, [aplicarPatch, focarPreco])

  useEffect(() => {
    const bruto = valores.isbn?.trim() ?? ""
    if (!bruto) {
      isbnResolvidoRef.current = ""
      setNaoEncontrado(false)
      setDuplicado(undefined)
      return
    }
    const codigo = normalizeBookCode(bruto)
    if (!codigo || codigo === isbnResolvidoRef.current) return
    const timer = setTimeout(() => buscarIsbn(codigo), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [valores.isbn, buscarIsbn])

  const buscarTitulo = useCallback(async (termo: string) => {
    setBuscandoTitulo(true)
    try {
      const resultados = await api.buscarPorTitulo(termo)
      setCandidatosTitulo(resultados)
    } catch {
      // Falha silenciosa — o preenchimento manual continua disponível.
    } finally {
      setBuscandoTitulo(false)
    }
  }, [])

  useEffect(() => {
    const termo = valores.titulo.trim()
    if (termo.length < TITULO_MIN_CHARS || termo === tituloResolvidoRef.current) {
      setCandidatosTitulo(null)
      return
    }
    const timer = setTimeout(() => buscarTitulo(termo), DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [valores.titulo, buscarTitulo])

  const selecionarCandidatoTitulo = useCallback(
    async (candidato: CandidatoLivro) => {
      tituloResolvidoRef.current = candidato.titulo
      if (candidato.isbn) isbnResolvidoRef.current = candidato.isbn
      setCandidatosTitulo(null)
      aplicarPatch({
        tipo: candidato.tipo,
        isbn: candidato.isbn,
        titulo: candidato.titulo,
        subtitulo: candidato.subtitulo,
        autores: candidato.autores,
        editora: candidato.editora,
        ano_publicacao: candidato.ano_publicacao,
        paginas: candidato.paginas,
        categorias: candidato.categorias,
        capa_path: candidato.capa_path,
        fonte: aplicarFonte(candidato.fonte, candidato.fonte_original),
        external_id: candidato.external_id,
        serie: candidato.serie,
        volume: candidato.volume,
      })
      capaUrlPendenteRef.current = candidato.capa_path
        ? undefined
        : candidato.capa_url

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
      setNaoEncontrado(false)
      focarPreco()
    },
    [aplicarPatch, focarPreco],
  )

  const pararCamera = useCallback(() => {
    scannerRef.current?.stop()
    scannerRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  const onCodigoDetectado = useCallback((raw: string) => {
    if (scanningPausedRef.current) return
    const codigo = normalizeBookCode(raw)
    if (!codigo) return
    scanningPausedRef.current = true
    playBeep()
    aplicarPatch({ isbn: codigo })
    setCameraAberta(false)
  }, [aplicarPatch])

  const iniciarCamera = useCallback(async () => {
    if (iniciandoCameraRef.current) return
    iniciandoCameraRef.current = true
    try {
      const video = videoRef.current
      if (!video) return

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
      })
      streamRef.current = stream
      video.srcObject = stream
      await video.play()
      setErroCamera(null)
      scanningPausedRef.current = false
      scannerRef.current = await startScanner(video, onCodigoDetectado)
    } catch {
      pararCamera()
      setErroCamera("Câmera indisponível ou sem permissão de acesso.")
    } finally {
      iniciandoCameraRef.current = false
    }
  }, [onCodigoDetectado, pararCamera])

  useEffect(() => {
    if (cameraAberta) iniciarCamera()
    return () => {
      if (cameraAberta) pararCamera()
    }
  }, [cameraAberta, iniciarCamera, pararCamera])

  useEffect(() => () => pararCamera(), [pararCamera])

  const abrirCamera = useCallback(() => {
    setErroCamera(null)
    setCameraAberta(true)
  }, [])

  const fecharCamera = useCallback(() => {
    setCameraAberta(false)
  }, [])

  const limparFormulario = useCallback(() => {
    setValores(FORM_VAZIO)
    setDuplicado(undefined)
    setNaoEncontrado(false)
    setCandidatosTitulo(null)
    isbnResolvidoRef.current = ""
    tituloResolvidoRef.current = ""
    capaUrlPendenteRef.current = undefined
    capaArquivoPendenteRef.current = undefined
    setEstado("pronto")
  }, [])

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
      onSuccess: async (criado) => {
        const arquivoCapa = capaArquivoPendenteRef.current
        if (arquivoCapa) {
          try {
            await api.trocarCapa(criado.id, arquivoCapa)
          } catch {
            toast.error("Livro salvo, mas o upload da capa falhou")
          }
        }
        toast.success(`"${valores.titulo}" salvo`)
        queryClient.invalidateQueries({ queryKey: ["livros"] })
        queryClient.invalidateQueries({ queryKey: ["estatisticas"] })
        limparFormulario()
      },
      onError: (err) => {
        toast.error(err instanceof Error ? err.message : "Erro ao salvar")
        setEstado("pronto")
      },
    })
  }, [valores, salvarMutation, queryClient, limparFormulario])

  const cancelar = useCallback(() => {
    limparFormulario()
  }, [limparFormulario])

  const onChange = useCallback((patch: Partial<FormValues>) => {
    setValores((v) => ({ ...v, ...patch }))
  }, [])

  const selecionarArquivoCapa = useCallback((arquivo: File) => {
    capaArquivoPendenteRef.current = arquivo
    capaUrlPendenteRef.current = undefined
  }, [])

  return {
    estado,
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
    salvando: estado === "salvando",
  }
}
