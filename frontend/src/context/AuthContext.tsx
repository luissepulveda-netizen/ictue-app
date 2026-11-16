import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { NOMBRE_ROL, PORTAL_URL, type RolIctue } from '../lib/acceso'
import { supabase } from '../supabaseClient'

// Acceso único por el Portal ICTUE (desde el 14-11-2026): esta aplicación ya no
// tiene pantalla de inicio de sesión. El Portal la abre con #sso=… y el perfil es
// el mismo en todas las aplicaciones (tabla admins_seminario, migraciones 33 y 35).

export interface Permisos {
  /** Ingresar o corregir conteos: superusuario, administrador y Responsable del área Conteo. */
  ingresar: boolean
  /** Explorar estadísticas: todos los perfiles. */
  explorar: boolean
  /** Informes especiales en PDF: superusuario, administrador y visualizador. */
  informes: boolean
}

export interface Perfil {
  nombre: string
  rol: RolIctue
  lideraAreas: string[]
  permisos: Permisos
}

interface AuthContextValue {
  session: Session | null
  perfil: Perfil | null
  cargando: boolean
  esSuperAdmin: boolean
  cerrarSesion: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

function permisosDe(rol: RolIctue, areas: string[]): Permisos {
  return {
    ingresar: rol === 'superusuario' || rol === 'administrador' || (rol === 'responsable' && areas.includes('CONTEO')),
    explorar: true,
    informes: rol === 'superusuario' || rol === 'administrador' || rol === 'visualizador',
  }
}

const ROLES_VALIDOS = Object.keys(NOMBRE_ROL) as RolIctue[]
const usarFixture = import.meta.env.VITE_USE_FIXTURE === 'true'

/**
 * Toma la sesión que entrega el Portal (#sso=…) y borra el fragmento del historial.
 * Se canjea UNA sola vez por carga de página, aunque el proveedor se monte dos veces.
 */
let canjeDelPortal: Promise<void> | null = null
function adoptarSesionDelPortal() {
  canjeDelPortal ??= canjear()
  return canjeDelPortal
}
async function canjear() {
  const m = window.location.hash.match(/^#sso=(.+)$/)
  if (!m) return
  history.replaceState(null, '', window.location.pathname + window.location.search)
  try {
    // t: llave de un solo uso → sesión propia e independiente del Portal (a/r: método anterior)
    const d = JSON.parse(atob(decodeURIComponent(m[1]))) as { t?: string; a?: string; r?: string }
    if (d.t) await supabase.auth.verifyOtp({ token_hash: d.t, type: 'magiclink' })
    else if (d.a && d.r) await supabase.auth.setSession({ access_token: d.a, refresh_token: d.r })
  } catch {
    // Enlace incompleto: se pedirá entrar de nuevo por el Portal
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    // Demo (sin base de datos): el perfil se elige con localStorage 'conteo-demo-rol'
    if (usarFixture) {
      const guardado = localStorage.getItem('conteo-demo-rol') as RolIctue | null
      const rol = guardado && ROLES_VALIDOS.includes(guardado) ? guardado : 'superusuario'
      const areas = rol === 'responsable' ? ['CONTEO'] : []
      setSession({ user: { id: 'demo' } } as Session)
      setPerfil({ nombre: 'Usuario demo', rol, lideraAreas: areas, permisos: permisosDe(rol, areas) })
      setCargando(false)
      return
    }
    let vivo = true
    let dejarDeEscuchar = () => {}
    adoptarSesionDelPortal().then(async () => {
      const { data } = await supabase.auth.getSession()
      if (!vivo) return
      setSession(data.session)
      if (!data.session) setCargando(false)
      // Se escuchan los cambios recién ahora: escuchar desde el inicio hace que
      // Supabase avise "sin sesión" mientras se canjea la llave del Portal.
      const { data: listener } = supabase.auth.onAuthStateChange((_evento, s) => setSession(s))
      dejarDeEscuchar = () => listener.subscription.unsubscribe()
    })
    return () => {
      vivo = false
      dejarDeEscuchar()
    }
  }, [])

  useEffect(() => {
    if (usarFixture) return
    if (!session) {
      setPerfil(null)
      return
    }
    let cancelado = false
    supabase.rpc('mi_acceso_ictue').then(({ data }) => {
      if (cancelado) return
      const fila = (data as { nombre: string; rol: string; lidera_areas: string[] | null }[] | null)?.[0]
      const rol = fila && ROLES_VALIDOS.includes(fila.rol as RolIctue) ? (fila.rol as RolIctue) : null
      const areas = fila?.lidera_areas ?? []
      setPerfil(fila && rol ? { nombre: fila.nombre, rol, lideraAreas: areas, permisos: permisosDe(rol, areas) } : null)
      setCargando(false)
    })
    return () => {
      cancelado = true
    }
  }, [session])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      perfil,
      cargando,
      esSuperAdmin: perfil?.rol === 'superusuario',
      cerrarSesion: async () => {
        // Solo esta aplicación (scope local): sin esto, Supabase cierra TODAS las sesiones, incluida la del Portal
        if (!usarFixture) await supabase.auth.signOut({ scope: 'local' })
        window.location.href = PORTAL_URL
      },
    }),
    [session, perfil, cargando],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Valor por defecto para componentes compartidos (ej. Explorar.tsx) que también se
// montan en la app pública sin login, donde no existe <AuthProvider> — sin sesión, sin
// perfil, sin permisos.
const SIN_PROVEEDOR: AuthContextValue = {
  session: null,
  perfil: null,
  cargando: false,
  esSuperAdmin: false,
  cerrarSesion: async () => {},
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  return ctx ?? SIN_PROVEEDOR
}
