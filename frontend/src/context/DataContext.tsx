import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../supabaseClient'
import type { AreaServicio, FilaAsistencia } from '../types'

const PAGE_SIZE = 1000

async function fetchAllAsistencia(): Promise<FilaAsistencia[]> {
  const filas: FilaAsistencia[] = []
  let from = 0
  for (;;) {
    const { data, error } = await supabase
      .from('v_asistencia')
      .select('*')
      .order('fecha', { ascending: true })
      .order('hora', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    filas.push(...(data as FilaAsistencia[]))
    if (!data || data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }
  return filas
}

interface DataContextValue {
  filas: FilaAsistencia[]
  areas: AreaServicio[]
  loading: boolean
  error: string | null
  refrescar: () => Promise<void>
}

export const DataContext = createContext<DataContextValue | undefined>(undefined)
export type { DataContextValue }

export function DataProvider({ children }: { children: ReactNode }) {
  const [filas, setFilas] = useState<FilaAsistencia[]>([])
  const [areas, setAreas] = useState<AreaServicio[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [asistenciaData, areasRes] = await Promise.all([
        fetchAllAsistencia(),
        supabase.from('areas_servicio').select('*').order('orden', { ascending: true }),
      ])
      if (areasRes.error) throw areasRes.error
      setFilas(asistenciaData)
      setAreas((areasRes.data as AreaServicio[]) ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error desconocido al cargar datos')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const value = useMemo<DataContextValue>(
    () => ({ filas, areas, loading, error, refrescar: cargar }),
    [filas, areas, loading, error, cargar],
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData debe usarse dentro de <DataProvider>')
  return ctx
}
