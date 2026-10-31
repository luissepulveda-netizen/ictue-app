import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../supabaseClient'

export interface Permisos {
  ingresar: boolean
  explorar: boolean
}

export interface Perfil {
  nombre: string
  rol: string
  permisos: Permisos
}

const PERMISOS_DEFECTO: Permisos = { ingresar: true, explorar: true }

interface AuthContextValue {
  session: Session | null
  perfil: Perfil | null
  cargando: boolean
  esSuperAdmin: boolean
  cerrarSesion: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setCargando(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_evento, session) => {
      setSession(session)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setPerfil(null)
      return
    }
    let cancelado = false
    supabase
      .from('perfiles')
      .select('nombre, rol, permisos')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => {
        if (cancelado) return
        setPerfil(
          data
            ? { nombre: data.nombre, rol: data.rol, permisos: { ...PERMISOS_DEFECTO, ...(data.permisos ?? {}) } }
            : null,
        )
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
      esSuperAdmin: perfil?.rol === 'super_admin',
      cerrarSesion: async () => {
        await supabase.auth.signOut()
      },
    }),
    [session, perfil, cargando],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Valor por defecto para componentes compartidos (ej. Explorar.tsx) que también se
// montan en la app pública sin login, donde no existe <AuthProvider> — sin sesión, sin
// perfil, nunca super_admin.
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
