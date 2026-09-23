import { formatFechaCorta, formatNumero, formatPorcentaje, formatHora, NOMBRES_DIA_SEMANA } from './format'
import type { ReunionAgregada, ResumenInstante } from './aggregate'
import { rankingExpositores } from './aggregate'
import { conTitulo } from './genero'

function nombreDia(diaSemanaNum: number): string {
  return NOMBRES_DIA_SEMANA[diaSemanaNum - 1] ?? ''
}

function formatFechaSinDia(fechaISO: string): string {
  // "domingo 30 de agosto de 2026" -> "30 de agosto de 2026"
  return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(fechaISO + 'T12:00:00'),
  )
}

/** Genera 2 a 5 frases de análisis en español, en tono pastoral y orientado a decisiones,
 * a partir del resumen de un horario específico (p.ej. "domingo 11:00"). */
export function generarAnalisisInstante(
  resumen: ResumenInstante,
  reuniones: ReunionAgregada[],
  areaPrincipalId: string,
): string[] {
  const frases: string[] = []
  const dia = nombreDia(resumen.diaSemanaNum)
  const expositoresConTitulo = resumen.expositores.map(conTitulo)

  let f1 = `El ${dia} ${formatFechaSinDia(resumen.fecha)} a las ${formatHora(resumen.hora)} h se registraron ${formatNumero(resumen.total)} asistentes en total`
  if (expositoresConTitulo.length > 0) {
    f1 += `, con ${expositoresConTitulo.join(' y ')} como expositor${expositoresConTitulo.length > 1 ? 'es' : ''}`
  }
  f1 += '.'
  frases.push(f1)

  const partes: string[] = []
  if (resumen.variacionSemanaPasada !== null && resumen.semanaPasada) {
    const dirPalabra = resumen.variacionSemanaPasada >= 0 ? 'más' : 'menos'
    partes.push(
      `${formatPorcentaje(Math.abs(resumen.variacionSemanaPasada)).replace('+', '')} ${dirPalabra} que la semana pasada a este mismo horario (${formatFechaCorta(resumen.semanaPasada.fecha)})`,
    )
  }
  if (partes.length > 0) frases.push(`Esto es ${partes.join(' y ')}.`)

  if (resumen.comparativoMensual.variacion !== null) {
    const dirPalabra = resumen.comparativoMensual.variacion >= 0 ? 'más' : 'menos'
    frases.push(
      `El acumulado de este mes (${formatNumero(resumen.comparativoMensual.totalActual)} en las primeras ${resumen.comparativoMensual.reunionesUsadas} reuniones) es ${formatPorcentaje(Math.abs(resumen.comparativoMensual.variacion)).replace('+', '')} ${dirPalabra} que en el mismo tramo de ${resumen.comparativoMensual.anioAnterior}.`,
    )
  }

  if (resumen.totalDelDia !== resumen.total) {
    frases.push(`Sumando todas las reuniones de ese día, el total fue de ${formatNumero(resumen.totalDelDia)} asistentes.`)
  }

  const principalDelInstante = resumen.porArea.find((a) => a.areaId === areaPrincipalId)

  // Análisis atractivo #1: cómo viene este horario comparado con su propio promedio del
  // último año (reemplaza la comparación con "el top de la historia").
  if (resumen.comparativoSlot && resumen.comparativoSlot.reunionesUsadas >= 3) {
    const { variacion, promedio, reunionesUsadas } = resumen.comparativoSlot
    if (variacion !== null && Math.abs(variacion) >= 5) {
      const dirPalabra = variacion >= 0 ? 'por sobre' : 'por debajo de'
      frases.push(
        `Este horario (${dia} ${formatHora(resumen.hora)} h) está un ${formatPorcentaje(Math.abs(variacion)).replace('+', '')} ${dirPalabra} su promedio de los últimos 12 meses (${formatNumero(promedio)} asistentes, en ${reunionesUsadas} reuniones).`,
      )
    }
  }

  // Análisis atractivo #2: cómo viene el expositor contra su propio promedio histórico.
  if (expositoresConTitulo.length === 1 && principalDelInstante) {
    const expositor = resumen.expositores[0]
    const ranking = rankingExpositores(reuniones, areaPrincipalId)
    const stats = ranking.find((r) => r.expositor === expositor)
    if (stats && stats.reuniones >= 3) {
      const vsPromedio = ((principalDelInstante.cantidad - stats.promedio) / stats.promedio) * 100
      if (Math.abs(vsPromedio) >= 5) {
        const dirPalabra = vsPromedio >= 0 ? 'por sobre' : 'por debajo de'
        frases.push(
          `${conTitulo(expositor)} predicó un ${formatPorcentaje(Math.abs(vsPromedio)).replace('+', '')} ${dirPalabra} su propio promedio histórico en ${principalDelInstante.areaNombre} (${formatNumero(stats.promedio)} asistentes en ${stats.reuniones} reuniones).`,
        )
      }
    }
  }

  return frases
}
