import { es } from 'date-fns/locale'
import { format, parseISO } from 'date-fns'

export function formatNumero(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—'
  return new Intl.NumberFormat('es-CL').format(n)
}

export function formatFechaLarga(fechaISO: string): string {
  return format(parseISO(fechaISO), "EEEE d 'de' MMMM 'de' yyyy", { locale: es })
}

export function formatFechaCorta(fechaISO: string): string {
  return format(parseISO(fechaISO), 'dd-MM-yyyy')
}

export function formatHora(hora: string): string {
  // hora viene como "HH:MM:SS"
  return hora.slice(0, 5)
}

export function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function formatPorcentaje(n: number | null): string {
  if (n === null || Number.isNaN(n)) return '—'
  const signo = n > 0 ? '+' : ''
  return `${signo}${n.toFixed(1)}%`
}

export const NOMBRES_MES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export const NOMBRES_DIA_SEMANA = [
  'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo',
]
