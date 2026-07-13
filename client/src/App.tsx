import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Toaster } from "@/components/ui/sonner"
import { cn } from "@/lib/utils"
import { Captura } from "@/features/captura/Captura"
import { Acervo } from "@/features/acervo/Acervo"
import { Library, ScanLine } from "lucide-react"

const queryClient = new QueryClient()

function Nav() {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
      isActive
        ? "bg-primary text-primary-foreground"
        : "text-muted-foreground hover:text-foreground hover:bg-accent",
    )

  return (
    <header className="border-b bg-card sticky top-0 z-40">
      <div className="flex items-center gap-4 px-4 h-14">
        <span className="font-semibold tracking-tight">Estante</span>
        <nav className="flex items-center gap-1">
          <NavLink to="/" end className={linkClass}>
            <ScanLine className="size-4" />
            Captura
          </NavLink>
          <NavLink to="/acervo" className={linkClass}>
            <Library className="size-4" />
            Acervo
          </NavLink>
        </nav>
      </div>
    </header>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="flex h-svh flex-col overflow-hidden overscroll-none">
          <Nav />
          <main className="min-h-0 flex-1 overflow-hidden overscroll-none">
            <Routes>
              <Route path="/" element={<Captura />} />
              <Route path="/acervo" element={<Acervo />} />
            </Routes>
          </main>
        </div>
        <Toaster />
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
