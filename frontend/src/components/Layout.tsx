import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { NOMBRE_ROL, PORTAL_URL } from '../lib/acceso'
import { registrar } from '../lib/auditoria'
import { LogoConTexto } from './Logo'

export default function Layout() {
  const { cerrarSesion, perfil } = useAuth()
  const { pathname } = useLocation()

  // Auditoría: cada pantalla consultada
  useEffect(() => {
    const pantalla = pathname.startsWith('/ingresar') ? ['consulta.ingresar', 'Abrió Ingresar asistencia'] : pathname.startsWith('/explorar') ? ['consulta.explorar', 'Abrió Explorar estadísticas'] : ['consulta.inicio', 'Abrió el inicio de Estadística Conteo']
    registrar(pantalla[0], pantalla[1])
  }, [pathname])

  // Usuarios y auditoría se gestionan en el Portal ICTUE (acceso único)
  const links = [
    { to: '/', label: 'Inicio', icon: '🏠' },
    ...(perfil?.permisos.ingresar ? [{ to: '/ingresar', label: 'Ingresar asistencia', icon: '📝' }] : []),
    ...(perfil?.permisos.explorar ? [{ to: '/explorar', label: 'Explorar estadísticas', icon: '📊' }] : []),
  ]

  return (
    <div className="min-h-screen bg-gradient-to-b from-red-50/60 via-[#faf7f2] to-[#faf7f2]">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <LogoConTexto subtitle="Estadística de reuniones" />
          <div className="flex min-w-0 items-center gap-2">
            {perfil && (
              <div className="hidden min-w-0 text-right sm:block">
                <p className="truncate text-sm font-semibold text-stone-800">{perfil.nombre}</p>
                <p className="text-xs text-stone-500">{NOMBRE_ROL[perfil.rol]}</p>
              </div>
            )}
            <a
              href={PORTAL_URL}
              title="Volver al Portal ICTUE (todas las aplicaciones)"
              className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100"
            >
              ← Portal
            </a>
            <button
              onClick={() => {
                registrar('sesion.cerrar', 'Salió de Estadística Conteo')
                cerrarSesion()
              }}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-700"
            >
              Salir
            </button>
          </div>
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
