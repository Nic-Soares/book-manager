import { useCallback, useEffect, useState } from "react"

export type Tema = "light" | "dark" | "system"

const CHAVE_TEMA = "estante:tema"

function temaSalvo(): Tema {
  const tema = localStorage.getItem(CHAVE_TEMA)
  return tema === "light" || tema === "dark" || tema === "system"
    ? tema
    : "system"
}

function aplicaTema(tema: Tema) {
  const escuro = tema === "dark" ||
    (tema === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", escuro)
}

export function useTema() {
  const [tema, setTema] = useState<Tema>(temaSalvo)

  useEffect(() => {
    aplicaTema(tema)
    if (tema !== "system") return

    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const aoMudar = () => aplicaTema("system")
    media.addEventListener("change", aoMudar)
    return () => media.removeEventListener("change", aoMudar)
  }, [tema])

  const definirTema = useCallback((novoTema: Tema) => {
    localStorage.setItem(CHAVE_TEMA, novoTema)
    setTema(novoTema)
  }, [])

  return { tema, definirTema }
}
