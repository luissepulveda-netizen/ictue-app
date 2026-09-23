/** Antepone "Pr." (masculino) o "Pra." (femenino) al nombre de un expositor.
 * Los nombres conocidos están en una lista curada (más confiable); para nombres nuevos
 * que no estén en la lista, se adivina por el primer nombre (heurística simple de
 * español: termina en "a" → femenino). No es infalible — si un nombre nuevo queda mal
 * clasificado, agregarlo a `EXPOSITORES_FEMENINO` o `EXPOSITORES_MASCULINO` abajo. */

const EXPOSITORES_FEMENINO = new Set([
  'Carla Hornung',
  'Daniela Chaparro',
  'Daniela Freidzon',
  'Ester Lozano',
  'Jessica Letelier',
  'Karen Espinoza',
  'Laila Olivera',
  'Michelle Ruiz',
  'Sofia Bocache',
  'Sofía Bocache',
])

// Nombres que terminan en "a" pero son masculinos (excepción a la heurística).
const EXCEPCIONES_MASCULINAS = new Set(['Luca', 'Josúe', 'Josué', 'Tobías', 'Elías', 'Isaías', 'Matías'])

// Entradas que no son un nombre de una sola persona — no se les antepone título.
const SIN_PREFIJO = new Set(['Pastores Rodriguez'])

function esFemenino(primerNombre: string): boolean {
  if (EXPOSITORES_FEMENINO.has(primerNombre)) return true
  if (EXCEPCIONES_MASCULINAS.has(primerNombre)) return false
  return primerNombre.toLowerCase().endsWith('a')
}

function conTituloUnaPersona(nombre: string): string {
  const nombreLimpio = nombre.trim()
  if (!nombreLimpio) return nombreLimpio
  if (SIN_PREFIJO.has(nombreLimpio)) return nombreLimpio
  if (/^pastor\b/i.test(nombreLimpio)) return nombreLimpio.replace(/^pastor\.?\s*/i, 'Pr. ')
  if (/^pastora\b/i.test(nombreLimpio)) return nombreLimpio.replace(/^pastora\.?\s*/i, 'Pra. ')
  if (/^(pr|pra)\.?\s/i.test(nombreLimpio)) return nombreLimpio // ya tiene título
  const esF = EXPOSITORES_FEMENINO.has(nombreLimpio) || esFemenino(nombreLimpio.split(' ')[0])
  return `${esF ? 'Pra.' : 'Pr.'} ${nombreLimpio}`
}

/** Antepone el título correspondiente. Maneja también exposiciones conjuntas
 * ("Israel Chaparro y Ester Lozano", "Daniela Freidzon & Chad Maccabe"). */
export function conTitulo(nombreExpositor: string | null | undefined): string {
  if (!nombreExpositor) return ''
  const separador = nombreExpositor.includes(' y ') ? ' y ' : nombreExpositor.includes(' & ') ? ' & ' : null
  if (separador) {
    return nombreExpositor
      .split(separador)
      .map((parte) => conTituloUnaPersona(parte))
      .join(separador)
  }
  return conTituloUnaPersona(nombreExpositor)
}
