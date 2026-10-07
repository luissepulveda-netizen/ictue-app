import { addDays, differenceInCalendarDays, format, parseISO, setISOWeek, startOfISOWeek, subDays } from 'date-fns'
import type { FilaAsistencia } from '../types'
import { NOMBRES_DIA_SEMANA } from './format'

export interface AreaCantidad {
  areaId: string
  areaNombre: string
  areaColor: string
  esPrincipal: boolean
  cantidad: number | null
}

export interface ReunionAgregada {
  id: string
  fecha: string
  diaSemanaNum: number // 1=lunes .. 7=domingo
  anio: number
  mes: number
  semanaIso: number
  hora: string
  seccion: number
  expositor: string | null
  observaciones: string | null
  areas: Map<string, AreaCantidad>
}

/** Agrupa las filas planas (reunión x área) en reuniones, ordenadas por fecha/hora ascendente. */
export function agruparReuniones(filas: FilaAsistencia[]): ReunionAgregada[] {
  const mapa = new Map<string, ReunionAgregada>()
  for (const f of filas) {
    let r = mapa.get(f.reunion_id)
    if (!r) {
      r = {
        id: f.reunion_id,
        fecha: f.fecha,
        diaSemanaNum: f.dia_semana_num,
        anio: f.anio,
        mes: f.mes,
        semanaIso: f.semana_iso,
        hora: f.hora,
        seccion: f.seccion,
        expositor: f.expositor,
        observaciones: f.reunion_observaciones,
        areas: new Map(),
      }
      mapa.set(f.reunion_id, r)
    }
    r.areas.set(f.area_id, {
      areaId: f.area_id,
      areaNombre: f.area_nombre,
      areaColor: f.area_color,
      esPrincipal: f.es_principal,
      cantidad: f.cantidad,
    })
  }
  return [...mapa.values()].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1
    return a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0
  })
}

export function idAreaPrincipal(reuniones: ReunionAgregada[]): string | null {
  for (const r of reuniones) {
    for (const a of r.areas.values()) {
      if (a.esPrincipal) return a.areaId
    }
  }
  return null
}

function variacionPct(actual: number, base: number): number | null {
  if (base === 0) return null
  return ((actual - base) / base) * 100
}

export type PuntoSemanalMultiAnio = { semana: number; etiqueta: string; mes: string } & Record<string, number | string | null>

/** Mes (abreviado) al que corresponde una semana ISO, usando un año de referencia
 * cualquiera — el número de semana determina el mes de forma prácticamente constante
 * año a año (el jueves de la semana manda, por la convención ISO 8601). */
function mesDeSemanaIso(semana: number): string {
  const jueves = addDays(startOfISOWeek(setISOWeek(new Date(2024, 0, 4), semana)), 3)
  return NOMBRES_MES_CORTO[jueves.getMonth()]
}

/** Serie semanal (semana ISO 1-52/53) con una columna por cada año presente en los datos —
 * para comparar el mismo período del calendario a través de los años, igual que
 * `serieMensualTodosLosAnios` pero a nivel de semana. `areaId` null suma todas las áreas. */
export function serieSemanalTodosLosAnios(reuniones: ReunionAgregada[], areaId: string | null): PuntoSemanalMultiAnio[] {
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b)
  const totales = new Map<string, number>()
  let semanaMax = 0
  for (const r of reuniones) {
    const cant = valorReunion(r, areaId)
    if (cant === null) continue
    const clave = `${r.anio}-${r.semanaIso}`
    totales.set(clave, (totales.get(clave) ?? 0) + cant)
    if (r.semanaIso > semanaMax) semanaMax = r.semanaIso
  }
  const out: PuntoSemanalMultiAnio[] = []
  for (let s = 1; s <= semanaMax; s++) {
    const fila: PuntoSemanalMultiAnio = { semana: s, etiqueta: `Sem ${s}`, mes: mesDeSemanaIso(s) }
    for (const anio of anios) {
      fila[String(anio)] = totales.get(`${anio}-${s}`) ?? null
    }
    out.push(fila)
  }
  return out
}

/** Cantidad de una reunión para un área específica, o la suma de todas las áreas si `areaId` es null. */
function valorReunion(r: ReunionAgregada, areaId: string | null): number | null {
  if (areaId !== null) return r.areas.get(areaId)?.cantidad ?? null
  let suma = 0
  let huboDato = false
  for (const a of r.areas.values()) {
    if (a.cantidad !== null) {
      suma += a.cantidad
      huboDato = true
    }
  }
  return huboDato ? suma : null
}

const NOMBRES_MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

function hoy(): { anio: number; mes: number } {
  const d = new Date()
  return { anio: d.getFullYear(), mes: d.getMonth() + 1 }
}

/** Reuniones con dato de un (año, mes) específico, ordenadas cronológicamente. */
function reunionesConDatoDelMes(reuniones: ReunionAgregada[], areaId: string | null, anio: number, mes: number): ReunionAgregada[] {
  return reuniones
    .filter((r) => r.anio === anio && r.mes === mes && valorReunion(r, areaId) !== null)
    .sort((a, b) => (a.fecha === b.fecha ? (a.hora < b.hora ? -1 : 1) : a.fecha < b.fecha ? -1 : 1))
}

/** Suma el total de un (año, mes), usando solo las primeras `limite` reuniones con dato
 * si se pasa un límite (para comparar "hasta el mismo punto" con un mes en curso). */
function totalMesTruncado(
  reuniones: ReunionAgregada[],
  areaId: string | null,
  anio: number,
  mes: number,
  limite: number | null,
): { total: number; usadas: number } {
  const lista = reunionesConDatoDelMes(reuniones, areaId, anio, mes)
  const usar = limite === null ? lista : lista.slice(0, limite)
  const total = usar.reduce((acc, r) => acc + (valorReunion(r, areaId) ?? 0), 0)
  return { total, usadas: usar.length }
}

export type PuntoMensualMultiAnio = { mes: number; nombreMes: string; truncado: boolean } & Record<string, number | string | boolean | null>

/** Serie mensual (Ene-Dic) con una columna por cada año presente en los datos. El mes
 * real en curso se trunca a la misma cantidad de reuniones ya ocurridas este mes, y esa
 * misma cantidad se aplica a los demás años para que la comparación sea justa (si no,
 * un mes completo de un año pasado siempre le ganaría a un mes a medias del año actual). */
export function serieMensualTodosLosAnios(reuniones: ReunionAgregada[], areaId: string | null): PuntoMensualMultiAnio[] {
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b)
  const { anio: anioActual, mes: mesActual } = hoy()
  const limiteMesActual = reunionesConDatoDelMes(reuniones, areaId, anioActual, mesActual).length

  const out: PuntoMensualMultiAnio[] = []
  for (let m = 1; m <= 12; m++) {
    const esMesActual = m === mesActual
    const fila: PuntoMensualMultiAnio = { mes: m, nombreMes: NOMBRES_MES_CORTO[m - 1], truncado: esMesActual }
    for (const anio of anios) {
      const { total, usadas } = totalMesTruncado(reuniones, areaId, anio, m, esMesActual ? limiteMesActual : null)
      fila[String(anio)] = usadas > 0 ? total : null
    }
    out.push(fila)
  }
  return out
}

/** Acumulado corrido mes a mes, una columna por año, cortado en el mes real en curso
 * (para que ningún año "adelante" siga sumando meses que a los demás años aún no les toca). */
export function acumuladoTodosLosAnios(reuniones: ReunionAgregada[], areaId: string | null): PuntoMensualMultiAnio[] {
  const mensual = serieMensualTodosLosAnios(reuniones, areaId)
  const { mes: mesActual } = hoy()
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b).map(String)
  const acumulados: Record<string, number> = {}
  const out: PuntoMensualMultiAnio[] = []
  for (const punto of mensual) {
    if (punto.mes > mesActual) break
    const fila: PuntoMensualMultiAnio = { mes: punto.mes, nombreMes: punto.nombreMes, truncado: punto.truncado }
    for (const anio of anios) {
      const v = punto[anio]
      if (typeof v === 'number') acumulados[anio] = (acumulados[anio] ?? 0) + v
      fila[anio] = acumulados[anio] ?? null
    }
    out.push(fila)
  }
  return out
}

export interface PuntoAnioMes {
  anio: number
  total: number
  reunionesUsadas: number
  truncado: boolean
}

/** Compara un mes específico (p.ej. septiembre) a través de todos los años disponibles.
 * Si ese mes es el mes real en curso, trunca todos los años a la misma cantidad de
 * reuniones que ya van este mes; si es un mes ya terminado, usa el total completo. */
export function comparativoMesTodosLosAnios(reuniones: ReunionAgregada[], areaId: string | null, mes: number): PuntoAnioMes[] {
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b)
  const { anio: anioActual, mes: mesActual } = hoy()
  const esMesActual = mes === mesActual
  const limite = esMesActual ? reunionesConDatoDelMes(reuniones, areaId, anioActual, mes).length : null
  return anios.map((anio) => {
    const { total, usadas } = totalMesTruncado(reuniones, areaId, anio, mes, limite)
    return { anio, total, reunionesUsadas: usadas, truncado: esMesActual }
  })
}

/** Total real de cada año, sin cortar por fecha ni cantidad de reuniones — para listados
 * puramente históricos donde cada año ya terminado debe verse completo (el año en curso
 * queda parcial de forma natural, simplemente porque todavía no existen reuniones
 * futuras en los datos). `areaId` null suma todas las áreas. */
export function totalesPorAnioCompleto(reuniones: ReunionAgregada[], areaId: string | null): { anio: number; total: number }[] {
  const mapa = new Map<number, number>()
  for (const r of reuniones) {
    const cant = valorReunion(r, areaId)
    if (cant === null) continue
    mapa.set(r.anio, (mapa.get(r.anio) ?? 0) + cant)
  }
  return [...mapa.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([anio, total]) => ({ anio, total }))
}

/** Total real de un mes específico (p.ej. septiembre) en cada año, sin la "misma cantidad
 * de reuniones" que aplica `comparativoMesTodosLosAnios` — para listados puramente
 * históricos donde cada año ya terminado debe verse completo. `areaId` null suma todas
 * las áreas. */
export function totalesPorMesCompleto(reuniones: ReunionAgregada[], areaId: string | null, mes: number): PuntoAnioMes[] {
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b)
  return anios.map((anio) => {
    const { total, usadas } = totalMesTruncado(reuniones, areaId, anio, mes, null)
    return { anio, total, reunionesUsadas: usadas, truncado: false }
  })
}

export interface TotalAnio {
  anio: number
  total: number
  reuniones: number
  promedio: number
}

/** Total por año, pero cada año pasado se corta en la misma fecha (mes+día) que
 * `fechaReferencia` (o que hoy, si no se pasa) — para no comparar un año completo contra
 * el año en curso todavía a medias. `areaId` null suma todas las áreas. */
export function totalesPorAnioHastaFecha(reuniones: ReunionAgregada[], areaId: string | null, fechaReferencia?: string): TotalAnio[] {
  let mesHoy: number
  let diaHoy: number
  if (fechaReferencia) {
    mesHoy = Number(fechaReferencia.slice(5, 7))
    diaHoy = Number(fechaReferencia.slice(8, 10))
  } else {
    const hoyDate = new Date()
    mesHoy = hoyDate.getMonth() + 1
    diaHoy = hoyDate.getDate()
  }
  const mapa = new Map<number, { total: number; n: number }>()
  for (const r of reuniones) {
    const cant = valorReunion(r, areaId)
    if (cant === null) continue
    const [, mesStr, diaStr] = r.fecha.split('-')
    const mesR = Number(mesStr)
    const diaR = Number(diaStr)
    if (mesR > mesHoy || (mesR === mesHoy && diaR > diaHoy)) continue
    const cur = mapa.get(r.anio) ?? { total: 0, n: 0 }
    cur.total += cant
    cur.n += 1
    mapa.set(r.anio, cur)
  }
  return [...mapa.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([anio, v]) => ({ anio, total: v.total, reuniones: v.n, promedio: Math.round(v.total / v.n) }))
}

/** Fechas (ordenadas ascendente) que tienen al menos un dato de asistencia registrado. */
export function fechasConDato(reuniones: ReunionAgregada[]): string[] {
  const set = new Set<string>()
  for (const r of reuniones) {
    if ([...r.areas.values()].some((a) => a.cantidad !== null)) set.add(r.fecha)
  }
  return [...set].sort()
}

interface TotalDia {
  fecha: string
  diaSemanaNum: number
  total: number
  horas: string[]
  expositores: string[]
  porArea: Map<string, { areaNombre: string; areaColor: string; esPrincipal: boolean; cantidad: number }>
}

function construirTotalesPorDia(reuniones: ReunionAgregada[]): Map<string, TotalDia> {
  const mapa = new Map<string, TotalDia>()
  for (const r of reuniones) {
    const tieneDato = [...r.areas.values()].some((a) => a.cantidad !== null)
    if (!tieneDato) continue
    let d = mapa.get(r.fecha)
    if (!d) {
      d = { fecha: r.fecha, diaSemanaNum: r.diaSemanaNum, total: 0, horas: [], expositores: [], porArea: new Map() }
      mapa.set(r.fecha, d)
    }
    if (!d.horas.includes(r.hora)) d.horas.push(r.hora)
    if (r.expositor && !d.expositores.includes(r.expositor)) d.expositores.push(r.expositor)
    for (const a of r.areas.values()) {
      if (a.cantidad === null) continue
      d.total += a.cantidad
      const cur = d.porArea.get(a.areaId)
      if (cur) cur.cantidad += a.cantidad
      else d.porArea.set(a.areaId, { areaNombre: a.areaNombre, areaColor: a.areaColor, esPrincipal: a.esPrincipal, cantidad: a.cantidad })
    }
  }
  return mapa
}

export interface AreaDelDia {
  areaId: string
  areaNombre: string
  areaColor: string
  esPrincipal: boolean
  cantidad: number
}

export interface ResumenDia {
  fecha: string
  diaSemanaNum: number
  horasIncluidas: string[]
  totalReuniones: number
  total: number
  porArea: AreaDelDia[]
  expositores: string[]
  anterior: { total: number; fecha: string } | null
  variacionAnterior: number | null
  anioPasado: { total: number; fecha: string } | null
  variacionAnioPasado: number | null
}

/** Arma el resumen del día completo: suma todas las reuniones/áreas de esa fecha (p.ej. el
 * culto de la mañana + el de la tarde) e indica cuáles se incluyeron. */
export function resumenDelDia(reuniones: ReunionAgregada[], fecha: string): ResumenDia | null {
  const totales = construirTotalesPorDia(reuniones)
  const dia = totales.get(fecha)
  if (!dia) return null

  const fechasOrdenadas = [...totales.keys()].sort()
  const idx = fechasOrdenadas.indexOf(fecha)

  const fechaAnterior = idx > 0 ? fechasOrdenadas[idx - 1] : null
  const diaAnterior = fechaAnterior ? totales.get(fechaAnterior)! : null

  // Busca, entre TODAS las fechas con dato en la ventana [300, 400] días atrás, la más
  // cercana a "hace 365 días" (sin cortar apenas encuentra una "suficientemente buena":
  // como hay muchas fechas candidatas, cortar temprano puede quedarse con una peor).
  let mejor: TotalDia | null = null
  let mejorDiff = Infinity
  const fechaActualDate = parseISO(fecha)
  for (let i = idx - 1; i >= 0; i--) {
    const f = fechasOrdenadas[i]
    const dias = differenceInCalendarDays(fechaActualDate, parseISO(f))
    if (dias < 300) continue
    if (dias > 400) break
    const diff = Math.abs(dias - 365)
    if (diff < mejorDiff) {
      mejorDiff = diff
      mejor = totales.get(f)!
    }
  }

  return {
    fecha: dia.fecha,
    diaSemanaNum: dia.diaSemanaNum,
    horasIncluidas: [...dia.horas].sort(),
    totalReuniones: dia.horas.length,
    total: dia.total,
    porArea: [...dia.porArea.entries()]
      .map(([areaId, v]) => ({ areaId, ...v }))
      .sort((a, b) => (a.esPrincipal === b.esPrincipal ? 0 : a.esPrincipal ? -1 : 1)),
    expositores: dia.expositores,
    anterior: diaAnterior ? { total: diaAnterior.total, fecha: diaAnterior.fecha } : null,
    variacionAnterior: diaAnterior ? variacionPct(dia.total, diaAnterior.total) : null,
    anioPasado: mejor ? { total: mejor.total, fecha: mejor.fecha } : null,
    variacionAnioPasado: mejor ? variacionPct(dia.total, mejor.total) : null,
  }
}

interface Instante {
  fecha: string
  hora: string
  diaSemanaNum: number
  total: number
  expositores: string[]
  porArea: Map<string, { areaNombre: string; areaColor: string; esPrincipal: boolean; cantidad: number }>
}

/** Agrupa por fecha+hora exactos (una "reunión" tal como la ve un pastor: p.ej. el culto
 * de las 11:00), sumando todas sus áreas. Normalmente coincide 1:1 con ReunionAgregada,
 * salvo el caso raro de dos filas con igual fecha+hora pero distinta "sección". */
function construirInstantes(reuniones: ReunionAgregada[]): Map<string, Instante> {
  const mapa = new Map<string, Instante>()
  for (const r of reuniones) {
    const tieneDato = [...r.areas.values()].some((a) => a.cantidad !== null)
    if (!tieneDato) continue
    const clave = `${r.fecha}|${r.hora}`
    let inst = mapa.get(clave)
    if (!inst) {
      inst = { fecha: r.fecha, hora: r.hora, diaSemanaNum: r.diaSemanaNum, total: 0, expositores: [], porArea: new Map() }
      mapa.set(clave, inst)
    }
    if (r.expositor && !inst.expositores.includes(r.expositor)) inst.expositores.push(r.expositor)
    for (const a of r.areas.values()) {
      if (a.cantidad === null) continue
      inst.total += a.cantidad
      const cur = inst.porArea.get(a.areaId)
      if (cur) cur.cantidad += a.cantidad
      else inst.porArea.set(a.areaId, { areaNombre: a.areaNombre, areaColor: a.areaColor, esPrincipal: a.esPrincipal, cantidad: a.cantidad })
    }
  }
  return mapa
}

/** Minutos desde medianoche de una hora "HH:MM:SS" (para comparar cercanía entre horas). */
function horaAMinutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

/** El instante de una fecha específica cuya hora está más cerca de `horaReferencia` (o
 * `null` si esa fecha no tiene ningún instante). Se usa para "semana pasada": si el
 * horario se corrió un poco esa semana (ej. 18:30 en vez de 19:30), sigue contando como
 * la misma reunión en vez de mostrar "sin datos" por una diferencia de hora exacta. */
function instanteMasCercanoEnFecha(instantes: Map<string, Instante>, fecha: string, horaReferencia: string): Instante | null {
  let mejor: Instante | null = null
  let mejorDiff = Infinity
  const minutosRef = horaAMinutos(horaReferencia)
  for (const inst of instantes.values()) {
    if (inst.fecha !== fecha) continue
    const diff = Math.abs(horaAMinutos(inst.hora) - minutosRef)
    if (diff < mejorDiff) {
      mejorDiff = diff
      mejor = inst
    }
  }
  return mejor
}

/** Lista de (fecha, hora) con datos, ordenadas ascendente — para el selector del panel. */
export function instantesConDato(reuniones: ReunionAgregada[]): { fecha: string; hora: string }[] {
  return [...construirInstantes(reuniones).values()]
    .sort((a, b) => (a.fecha === b.fecha ? (a.hora < b.hora ? -1 : 1) : a.fecha < b.fecha ? -1 : 1))
    .map((i) => ({ fecha: i.fecha, hora: i.hora }))
}

export interface ComparativoMensual {
  anioActual: number
  anioAnterior: number
  mes: number
  reunionesUsadas: number
  totalActual: number
  totalAnterior: number | null
  variacion: number | null
}

/** Acumulado del mes que contiene `fechaReferencia` (todas las áreas, sumando desde el
 * día 1 hasta esa fecha inclusive) contra el mismo mes del año anterior, truncado a la
 * misma cantidad de reuniones — para comparar en igualdad de condiciones aunque el mes
 * esté a medias. */
function comparativoMensualVsAnioAnterior(reuniones: ReunionAgregada[], fechaReferencia: string): ComparativoMensual {
  const anio = Number(fechaReferencia.slice(0, 4))
  const mes = Number(fechaReferencia.slice(5, 7))
  const lista = reunionesConDatoDelMes(reuniones, null, anio, mes)
  const reunionesUsadas = lista.filter((r) => r.fecha <= fechaReferencia).length
  const { total: totalActual } = totalMesTruncado(reuniones, null, anio, mes, reunionesUsadas)
  const { total: totalAnterior, usadas } = totalMesTruncado(reuniones, null, anio - 1, mes, reunionesUsadas)
  return {
    anioActual: anio,
    anioAnterior: anio - 1,
    mes,
    reunionesUsadas,
    totalActual,
    totalAnterior: usadas > 0 ? totalAnterior : null,
    variacion: usadas > 0 ? variacionPct(totalActual, totalAnterior) : null,
  }
}

export interface ComparativoAnual {
  anioActual: number
  anioAnterior: number
  totalActual: number
  totalAnterior: number | null
  variacion: number | null
}

/** Acumulado del año calendario que contiene `fechaReferencia` (desde el 1 de enero,
 * todas las áreas) contra el mismo tramo (mismo día y mes) del año anterior. */
function comparativoAnualVsAnioAnterior(reuniones: ReunionAgregada[], fechaReferencia: string): ComparativoAnual {
  const anio = Number(fechaReferencia.slice(0, 4))
  const mesRef = Number(fechaReferencia.slice(5, 7))
  const diaRef = Number(fechaReferencia.slice(8, 10))
  const dentroDelRango = (r: ReunionAgregada) => {
    if (r.mes < mesRef) return true
    if (r.mes > mesRef) return false
    return Number(r.fecha.slice(8, 10)) <= diaRef
  }
  let totalActual = 0
  let totalAnterior = 0
  let huboAnterior = false
  for (const r of reuniones) {
    if (!dentroDelRango(r)) continue
    const cant = valorReunion(r, null)
    if (cant === null) continue
    if (r.anio === anio) totalActual += cant
    else if (r.anio === anio - 1) {
      totalAnterior += cant
      huboAnterior = true
    }
  }
  return {
    anioActual: anio,
    anioAnterior: anio - 1,
    totalActual,
    totalAnterior: huboAnterior ? totalAnterior : null,
    variacion: huboAnterior ? variacionPct(totalActual, totalAnterior) : null,
  }
}

export interface ComparativoSlot {
  promedio: number
  reunionesUsadas: number
  variacion: number | null
}

/** Promedio de este mismo horario+día de semana en los últimos 365 días (sin contar la
 * reunión actual), y cómo se compara el total actual contra ese promedio. */
function comparativoSlotUltimoAnio(
  reuniones: ReunionAgregada[],
  fecha: string,
  hora: string,
  diaSemanaNum: number,
  totalActual: number,
): ComparativoSlot | null {
  const instantes = construirInstantes(reuniones)
  const fechaRef = parseISO(fecha)
  const valores: number[] = []
  for (const inst of instantes.values()) {
    if (inst.hora !== hora || inst.diaSemanaNum !== diaSemanaNum || inst.fecha === fecha) continue
    const dias = differenceInCalendarDays(fechaRef, parseISO(inst.fecha))
    if (dias < 0 || dias > 365) continue
    valores.push(inst.total)
  }
  if (valores.length === 0) return null
  const promedio = Math.round(valores.reduce((a, b) => a + b, 0) / valores.length)
  return { promedio, reunionesUsadas: valores.length, variacion: variacionPct(totalActual, promedio) }
}

export interface RecordSlot {
  maximoHistorico: number
  fechaRecord: string
  esNuevoRecord: boolean
}

/** Máximo histórico de asistencia para este mismo horario (mismo día de semana + hora,
 * cualquier año), comparado contra el total actual — para detectar y celebrar un récord. */
function recordSlotHistorico(
  reuniones: ReunionAgregada[],
  fecha: string,
  hora: string,
  diaSemanaNum: number,
  totalActual: number,
): RecordSlot | null {
  const instantes = construirInstantes(reuniones)
  let maximo = -1
  let fechaRecord = ''
  for (const inst of instantes.values()) {
    if (inst.hora !== hora || inst.diaSemanaNum !== diaSemanaNum || inst.fecha === fecha) continue
    if (inst.total > maximo) {
      maximo = inst.total
      fechaRecord = inst.fecha
    }
  }
  if (maximo < 0) return null
  return { maximoHistorico: maximo, fechaRecord, esNuevoRecord: totalActual > maximo }
}

export interface ResumenInstante {
  fecha: string
  hora: string
  diaSemanaNum: number
  total: number
  porArea: AreaDelDia[]
  expositores: string[]
  totalDelDia: number
  semanaPasada: { total: number; fecha: string } | null
  variacionSemanaPasada: number | null
  comparativoMensual: ComparativoMensual
  comparativoAnual: ComparativoAnual
  comparativoSlot: ComparativoSlot | null
  recordSlot: RecordSlot | null
}

/** Resumen de UN horario específico (p.ej. "domingo 30-08 11:00"): total sumando todas
 * sus áreas, desglose por área, y el total del día completo como dato de contexto.
 * Comparaciones:
 *  - "semana pasada": la reunión de fecha-7-días exacta, sin buscar más atrás si esa
 *    semana no hubo reunión — pero SIN exigir la misma hora exacta (si ese día tuvo más
 *    de un horario, se toma el más cercano a la hora actual), porque un horario corrido
 *    unos minutos/horas una semana puntual no debe mostrarse como "sin datos".
 *  - "comparativo mensual": el acumulado del mes en curso (todas las áreas) contra el
 *    mismo mes del año anterior, truncado a la misma cantidad de reuniones. */
export function resumenDeInstante(reuniones: ReunionAgregada[], fecha: string, hora: string): ResumenInstante | null {
  const instantes = construirInstantes(reuniones)
  const clave = `${fecha}|${hora}`
  const actual = instantes.get(clave)
  if (!actual) return null

  const fechaSemanaPasada = format(subDays(parseISO(fecha), 7), 'yyyy-MM-dd')
  const semanaPasada = instanteMasCercanoEnFecha(instantes, fechaSemanaPasada, hora)

  const totalDelDia = construirTotalesPorDia(reuniones).get(fecha)?.total ?? actual.total

  return {
    fecha: actual.fecha,
    hora: actual.hora,
    diaSemanaNum: actual.diaSemanaNum,
    total: actual.total,
    porArea: [...actual.porArea.entries()]
      .map(([areaId, v]) => ({ areaId, ...v }))
      .sort((a, b) => (a.esPrincipal === b.esPrincipal ? 0 : a.esPrincipal ? -1 : 1)),
    expositores: actual.expositores,
    totalDelDia,
    semanaPasada: semanaPasada ? { total: semanaPasada.total, fecha: semanaPasada.fecha } : null,
    variacionSemanaPasada: semanaPasada ? variacionPct(actual.total, semanaPasada.total) : null,
    comparativoMensual: comparativoMensualVsAnioAnterior(reuniones, fecha),
    comparativoAnual: comparativoAnualVsAnioAnterior(reuniones, fecha),
    comparativoSlot: comparativoSlotUltimoAnio(reuniones, fecha, hora, actual.diaSemanaNum, actual.total),
    recordSlot: recordSlotHistorico(reuniones, fecha, hora, actual.diaSemanaNum, actual.total),
  }
}

export interface FilaExpositor {
  expositor: string
  reuniones: number
  total: number
  promedio: number
  ultimaFecha: string
}

/** Ranking de expositores en el área principal (Reunión), para apoyar decisiones de agenda.
 * `hastaFecha` + `ventanaDias` acotan el cálculo a una ventana móvil (por defecto, el
 * último año terminando en `hastaFecha`); sin `hastaFecha` se usa todo el histórico.
 * `reunionesMinimas` exige ese número de reuniones o más (inclusive) para aparecer. */
export function rankingExpositores(
  reuniones: ReunionAgregada[],
  areaPrincipalId: string,
  opciones?: { hastaFecha?: string; ventanaDias?: number; reunionesMinimas?: number },
): FilaExpositor[] {
  const { hastaFecha, ventanaDias = 365, reunionesMinimas = 0 } = opciones ?? {}
  const fechaHasta = hastaFecha ? parseISO(hastaFecha) : null
  const mapa = new Map<string, { total: number; n: number; ultimaFecha: string }>()
  for (const r of reuniones) {
    if (!r.expositor) continue
    if (fechaHasta) {
      const dias = differenceInCalendarDays(fechaHasta, parseISO(r.fecha))
      if (dias < 0 || dias > ventanaDias) continue
    }
    const cant = r.areas.get(areaPrincipalId)?.cantidad
    if (cant === null || cant === undefined) continue
    const cur = mapa.get(r.expositor) ?? { total: 0, n: 0, ultimaFecha: r.fecha }
    cur.total += cant
    cur.n += 1
    if (r.fecha > cur.ultimaFecha) cur.ultimaFecha = r.fecha
    mapa.set(r.expositor, cur)
  }
  return [...mapa.entries()]
    .map(([expositor, v]) => ({
      expositor,
      reuniones: v.n,
      total: v.total,
      promedio: Math.round(v.total / v.n),
      ultimaFecha: v.ultimaFecha,
    }))
    .filter((f) => f.reuniones >= reunionesMinimas)
    .sort((a, b) => b.promedio - a.promedio)
}

export interface SerieSlotMultiAnio {
  etiqueta: string // "Domingo 11:00", "Martes 19:30", etc.
  diaSemanaNum: number
  hora: string
  puntos: PuntoSemanalMultiAnio[]
}

/** La hora que más se repite dentro de un grupo de reuniones (para usarla como etiqueta
 * representativa cuando se funden varias horas en una sola curva). */
function horaMasFrecuente(reuniones: ReunionAgregada[]): string {
  const cuenta = new Map<string, number>()
  for (const r of reuniones) cuenta.set(r.hora, (cuenta.get(r.hora) ?? 0) + 1)
  let mejorHora = reuniones[0]?.hora ?? '00:00:00'
  let mejorN = -1
  for (const [hora, n] of cuenta) {
    if (n > mejorN) {
      mejorN = n
      mejorHora = hora
    }
  }
  return mejorHora
}

type GrupoDia = 'martes' | 'jueves' | 'domingoManana' | 'domingoTarde'

/** Clasifica una reunión en uno de los 4 grupos recurrentes de la semana (martes, jueves,
 * domingo mañana, domingo tarde), o `null` si no es un horario regular de esos 3 días
 * (lunes, miércoles, viernes, sábado quedan fuera: son eventos puntuales, no calendario
 * regular). Las reuniones de domingo antes de las 13:00 (09:00, 11:00, 11:30 según el año)
 * se funden todas en "domingo mañana". */
function grupoDia(r: ReunionAgregada): GrupoDia | null {
  if (r.diaSemanaNum === 2) return 'martes'
  if (r.diaSemanaNum === 4) return 'jueves'
  if (r.diaSemanaNum === 7) return r.hora < '13:00:00' ? 'domingoManana' : 'domingoTarde'
  return null
}

/** Igual que `serieSemanalTodosLosAnios`, pero separada en las 4 reuniones recurrentes de
 * la semana (martes, jueves, domingo mañana y domingo tarde) para comparar cada una con
 * su propia curva por año. Se excluyen lunes, miércoles, viernes y sábado (eventos
 * puntuales: conferencias, vigilias, etc., no forman parte del calendario regular). Las
 * reuniones de domingo por la mañana (09:00, 11:00 y/o 11:30 según el año) se suman entre
 * sí y se muestran como una sola curva "Domingo 11:00".
 *
 * Dentro de martes/jueves/domingo-mañana también puede caer un evento puntual (ej. una
 * conferencia de varios días con sesiones a las 10:00/12:00/18:00, o un culto especial de
 * madrugada a las 06:00) que por coincidencia cae ese mismo día de la semana — si se
 * fusionara sin más, inflaría artificialmente esa semana muy por sobre el resto (pasó de
 * verdad: una conferencia de agosto con 4 sesiones el mismo jueves sumaba >13.000
 * asistentes en una sola semana). Por eso cada `hora` específica solo se fusiona si
 * aparece con regularidad real (al menos `minimoOcurrencias` fechas distintas en TODO el
 * histórico, sin importar el área elegida) — una hora que solo aparece 1-5 veces en años
 * se descarta como puntual, aunque su día de la semana sí sea uno de los 3 regulares.
 * `areaId` null suma todas las áreas. */
export function seriesPorSlotTodosLosAnios(reuniones: ReunionAgregada[], areaId: string | null, minimoOcurrencias = 8): SerieSlotMultiAnio[] {
  // Frecuencia de cada (grupo, hora) en TODO el histórico (cualquier área con dato),
  // para distinguir horarios recurrentes reales de eventos puntuales que cayeron el
  // mismo día de la semana.
  const fechasPorGrupoHora = new Map<string, Set<string>>()
  for (const r of reuniones) {
    const tieneDato = [...r.areas.values()].some((a) => a.cantidad !== null)
    if (!tieneDato) continue
    const grupo = grupoDia(r)
    if (!grupo) continue
    const clave = `${grupo}|${r.hora}`
    const fechas = fechasPorGrupoHora.get(clave)
    if (fechas) fechas.add(r.fecha)
    else fechasPorGrupoHora.set(clave, new Set([r.fecha]))
  }

  const grupos = new Map<GrupoDia, ReunionAgregada[]>()
  for (const r of reuniones) {
    const cant = valorReunion(r, areaId)
    if (cant === null) continue
    const grupo = grupoDia(r)
    if (!grupo) continue
    const ocurrenciasDeEstaHora = fechasPorGrupoHora.get(`${grupo}|${r.hora}`)?.size ?? 0
    if (ocurrenciasDeEstaHora < minimoOcurrencias) continue
    const lista = grupos.get(grupo)
    if (lista) lista.push(r)
    else grupos.set(grupo, [r])
  }

  const ORDEN: { clave: GrupoDia; diaSemanaNum: number }[] = [
    { clave: 'martes', diaSemanaNum: 2 },
    { clave: 'jueves', diaSemanaNum: 4 },
    { clave: 'domingoManana', diaSemanaNum: 7 },
    { clave: 'domingoTarde', diaSemanaNum: 7 },
  ]

  const out: SerieSlotMultiAnio[] = []
  for (const { clave, diaSemanaNum } of ORDEN) {
    const lista = grupos.get(clave)
    if (!lista || lista.length < minimoOcurrencias) continue
    const dia = NOMBRES_DIA_SEMANA[diaSemanaNum - 1]
    const hora = clave === 'domingoManana' ? '11:00:00' : horaMasFrecuente(lista)
    out.push({
      etiqueta: `${dia} ${hora.slice(0, 5)}`,
      diaSemanaNum,
      hora,
      puntos: serieSemanalTodosLosAnios(lista, areaId),
    })
  }
  return out
}
