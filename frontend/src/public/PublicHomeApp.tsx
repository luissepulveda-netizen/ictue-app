// Vista pública de solo lectura: Inicio + Explorar, sin necesidad de login.
// Se apoya en las políticas RLS de solo-lectura pública (select using (true)) de
// areas_servicio / reuniones / asistencia. No incluye "Ingresar asistencia".
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { DataProvider } from '../context/DataContext'
import { LogoConTexto } from '../components/Logo'
import Dashboard from '../pages/Dashboard'
import Explorar from '../pages/Explorar'

function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-red-50/60 via-[#faf7f2] to-[#faf7f2]">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <LogoConTexto subtitle="Vista pública de estadísticas" />
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 px-4 pb-2">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                isActive ? 'bg-red-600 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`
            }
          >
            🏠 Inicio
          </NavLink>
          <NavLink
            to="/explorar"
            className={({ isActive }) =>
              `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                isActive ? 'bg-red-600 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`
            }
          >
            📊 Explorar estadísticas
          </NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <p className="mx-auto max-w-6xl px-4 pb-6 text-center text-xs text-stone-400">
        Vista de solo lectura — Iglesia Cristo Tu Única Esperanza
      </p>
    </div>
  )
}

export default function PublicHomeApp() {
  return (
    <BrowserRouter>
      <DataProvider>
        <Routes>
          <Route
            path="/"
            element={
              <PublicLayout>
                <Dashboard />
              </PublicLayout>
            }
          />
          <Route
            path="/explorar"
            element={
              <PublicLayout>
                <Explorar />
              </PublicLayout>
            }
          />
        </Routes>
      </DataProvider>
    </BrowserRouter>
  )
}
