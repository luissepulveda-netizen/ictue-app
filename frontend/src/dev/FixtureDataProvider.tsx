// SOLO PARA DESARROLLO: permite previsualizar el frontend con datos históricos reales
// sin necesitar un backend Supabase desplegado. No se usa en producción.
import { useEffect, useState, type ReactNode } from 'react'
import { DataContext, type DataContextValue } from '../context/DataContext'
import type { AreaServicio, FilaAsistencia } from '../types'

export function FixtureDataProvider({ children }: { children: ReactNode }) {
  const [filas, setFilas] = useState<FilaAsistencia[]>([])
  const [areas, setAreas] = useState<AreaServicio[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      fetch('/fixture-filas.json').then((r) => r.json()),
      fetch('/fixture-areas.json').then((r) => r.json()),
    ]).then(([f, a]) => {
      setFilas(f)
      setAreas(a)
      setLoading(false)
    })
  }, [])

  const value: DataContextValue = {
    filas,
    areas,
    loading,
    error: null,
    refrescar: async () => {},
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}
