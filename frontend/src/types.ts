export interface AreaServicio {
  id: string
  nombre: string
  color: string
  orden: number
  activo: boolean
  es_principal: boolean
}

export interface Reunion {
  id: string
  fecha: string // YYYY-MM-DD
  hora: string // HH:MM:SS
  seccion: number
  expositor: string | null
  observaciones: string | null
}

/** Una fila de la vista v_asistencia: reunión x área. */
export interface FilaAsistencia {
  asistencia_id: string
  reunion_id: string
  fecha: string
  dia_semana_num: number // 1=lunes .. 7=domingo
  anio: number
  mes: number
  semana_iso: number
  hora: string
  seccion: number
  expositor: string | null
  reunion_observaciones: string | null
  area_id: string
  area_nombre: string
  area_color: string
  area_orden: number
  es_principal: boolean
  cantidad: number | null
  asistencia_observaciones: string | null
  updated_at: string
}
