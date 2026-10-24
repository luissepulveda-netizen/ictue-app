import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { LogoConTexto } from './Logo'

export default function Layout() {
  const { cerrarSesion, perfil, esSuperAdmin } = useAuth()

  const links = [
    { to: '/', label: 'Inicio', icon: '🏠' },
    ...(esSuperAdmin || (perfil?.permisos.ingresar ?? true)
      ? [{ to: '/ingresar', label: 'Ingresar asistencia', icon: '📝' }]
      : []),
    ...(esSuperAdmin || (perfil?.permisos.explorar ?? true)
      ? [{ to: '/explorar', label: 'Explorar estadísticas', icon: '📊' }]
      : []),
    ...(esSuperAdmin ? [{ to: '/admin', label: 'Administración', icon: '⚙️' }] : []),
  ]

  return (
    <div className="min-h-screen bg-gradient-to-b from-red-50/60 via-[#faf7f2] to-[#faf7f2]">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <LogoConTexto subtitle="Estadística de reuniones" />
          <button
            onClick={cerrarSesion}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-700"
          >
            Cerrar sesión
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 px-4 pb-2">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/'}
              className={({ isActive }) =>
                `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  isActive ? 'bg-red-600 text-white' : 'text-stone-600 hover:bg-stone-100'
                }`
              }
            >
              <span className="mr-1">{l.icon}</span>
              {l.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
