// Generador del "Informe Anual Pastoral" — balance de los primeros meses del año y FODA
// de la iglesia, con recomendaciones para lo que queda del año.
//
// Toda cifra se calcula EN VIVO a partir de las reuniones ya cargadas en la app (nada
// viene hardcodeado): el informe sirve igual este año que el próximo. La ventana de
// comparación "año a la fecha" usa el último mes calendario completo (si hoy es
// 01-nov-2026, la ventana es enero-octubre de 2026 vs. el mismo tramo de 2025) para que
// la comparación entre años sea pareja.
//
// Mismo encabezado/pie/paleta que el resto de los informes de ICTUE — ver pdfBranding.ts.
import jsPDF from 'jspdf'
import type { ReunionAgregada } from './aggregate'
import { idAreaPrincipal, seriesPorSlotTodosLosAnios } from './aggregate'
import { formatNumero, formatPorcentaje, NOMBRES_MES } from './format'
import {
  AMBAR,
  AMBAR_CLARO,
  AZUL,
  AZUL_CLARO,
  cargarImagen,
  dibujarDegradado,
  dibujarEncabezadoMarca,
  dibujarPie,
  GRIS,
  GRIS_CLARO,
  nuevaPagina,
  ROJO,
  ROSA,
  ROSA_CLARO,
  TEXTO,
  tituloSeccion,
  VERDE,
  VERDE_CLARO,
} from './pdfBranding'

const NOMBRES_MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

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

function pct(base: number, actual: number): number | null {
  return base > 0 ? ((actual - base) / base) * 100 : null
}

interface ResumenArea {
  areaId: string
  areaNombre: string
  esPrincipal: boolean
  actual: number
  anterior: number
  variacion: number | null
  ultimaFecha: string | null
}

interface ResumenSlot {
  etiqueta: string
  actual: number
  anterior: number
  variacion: number | null
}

interface AnalisisAnual {
  anioActual: number
  anioAnterior: number
  mesCorte: number // último mes calendario completo (1-12)
  serieMensualActual: number[] // índice 0 = enero
  serieMensualAnterior: number[]
  totalActual: number
  totalAnterior: number
  variacionTotal: number | null
  areas: ResumenArea[]
  areaPrincipal: ResumenArea | null
  slots: ResumenSlot[]
  expositores: { nombre: string; reuniones: number; total: number; parte: number }[]
  totalReunionesPrincipalConDato: number
  totalReunionesPrincipalSinDato: number
}

/** Arma todo el análisis cuantitativo del año a partir de las reuniones ya cargadas. */
function construirAnalisis(reuniones: ReunionAgregada[]): AnalisisAnual {
  const hoy = new Date()
  let anioActual = hoy.getFullYear()
  let mesCorte = hoy.getMonth() // mes calendario completo más reciente (getMonth() es 0-indexado => ya es "mes anterior" en base 1)
  if (mesCorte === 0) {
    mesCorte = 12
    anioActual -= 1
  }
  const anioAnterior = anioActual - 1

  const enVentana = (r: ReunionAgregada, anio: number) => r.anio === anio && r.mes >= 1 && r.mes <= mesCorte

  // --- Serie mensual (todas las áreas), para el gráfico de la portada ---
  const serieMensualActual = new Array(mesCorte).fill(0)
  const serieMensualAnterior = new Array(mesCorte).fill(0)
  for (const r of reuniones) {
    const cant = valorReunion(r, null)
    if (cant === null) continue
    if (enVentana(r, anioActual)) serieMensualActual[r.mes - 1] += cant
    else if (enVentana(r, anioAnterior)) serieMensualAnterior[r.mes - 1] += cant
  }
  const totalActual = serieMensualActual.reduce((a, b) => a + b, 0)
  const totalAnterior = serieMensualAnterior.reduce((a, b) => a + b, 0)

  // --- Por ministerio/área ---
  const idPrincipal = idAreaPrincipal(reuniones)
  const mapaAreas = new Map<string, ResumenArea>()
  for (const r of reuniones) {
    for (const a of r.areas.values()) {
      if (a.cantidad === null) continue
      let e = mapaAreas.get(a.areaId)
      if (!e) {
        e = { areaId: a.areaId, areaNombre: a.areaNombre, esPrincipal: a.esPrincipal, actual: 0, anterior: 0, variacion: null, ultimaFecha: null }
        mapaAreas.set(a.areaId, e)
      }
      if (!e.ultimaFecha || r.fecha > e.ultimaFecha) e.ultimaFecha = r.fecha
      if (enVentana(r, anioActual)) e.actual += a.cantidad
      else if (enVentana(r, anioAnterior)) e.anterior += a.cantidad
    }
  }
  for (const e of mapaAreas.values()) e.variacion = pct(e.anterior, e.actual)
  const areas = [...mapaAreas.values()].sort((a, b) => (b.esPrincipal ? 1 : 0) - (a.esPrincipal ? 1 : 0) || b.actual - a.actual)
  const areaPrincipal = areas.find((a) => a.areaId === idPrincipal) ?? null

  // --- Por reunión recurrente (martes / jueves / domingo mañana / domingo tarde) ---
  // Reutiliza la misma clasificación y el mismo filtro de frecuencia ya validados para el
  // gráfico "Por día de REUNION" del Explorador (evita duplicar la lógica y el riesgo de
  // volver a introducir el error de fusionar eventos puntuales en el calendario regular).
  const series = seriesPorSlotTodosLosAnios(reuniones, null)
  const slots: ResumenSlot[] = series.map((s) => {
    let actual = 0
    let anterior = 0
    for (const p of s.puntos) {
      const mesIdx = NOMBRES_MES_CORTO.indexOf(p.mes)
      if (mesIdx < 0 || mesIdx >= mesCorte) continue
      const vA = p[String(anioActual)]
      const vB = p[String(anioAnterior)]
      if (typeof vA === 'number') actual += vA
      if (typeof vB === 'number') anterior += vB
    }
    return { etiqueta: s.etiqueta, actual, anterior, variacion: pct(anterior, actual) }
  })

  // --- Concentración de expositores (área principal, año a la fecha) ---
  // Solo se consideran reuniones con expositor efectivamente registrado: mezclar los
  // "sin registrar" en el ranking haría ver una falta de registro como si fuera una
  // persona más, distorsionando la lectura de concentración de predicadores.
  const mapaExp = new Map<string, { reuniones: number; total: number }>()
  let totalPrincipalConExpositor = 0
  let reunionesPrincipalConDato = 0
  let reunionesPrincipalSinDato = 0
  for (const r of reuniones) {
    if (!enVentana(r, anioActual)) continue
    if (idPrincipal && !r.areas.has(idPrincipal)) continue
    const cant = idPrincipal ? valorReunion(r, idPrincipal) : null
    if (cant === null) {
      if (idPrincipal && r.areas.has(idPrincipal)) reunionesPrincipalSinDato++
      continue
    }
    reunionesPrincipalConDato++
    const nombre = r.expositor?.trim()
    if (!nombre) continue
    totalPrincipalConExpositor += cant
    const e = mapaExp.get(nombre) ?? { reuniones: 0, total: 0 }
    e.reuniones++
    e.total += cant
    mapaExp.set(nombre, e)
  }
  const expositores = [...mapaExp.entries()]
    .map(([nombre, v]) => ({ nombre, ...v, parte: totalPrincipalConExpositor > 0 ? v.total / totalPrincipalConExpositor : 0 }))
    .sort((a, b) => b.total - a.total)

  return {
    anioActual,
    anioAnterior,
    mesCorte,
    serieMensualActual,
    serieMensualAnterior,
    totalActual,
    totalAnterior,
    variacionTotal: pct(totalAnterior, totalActual),
    areas,
    areaPrincipal,
    slots,
    expositores,
    totalReunionesPrincipalConDato: reunionesPrincipalConDato,
    totalReunionesPrincipalSinDato: reunionesPrincipalSinDato,
  }
}

function formatVar(n: number | null): string {
  return n === null ? 'sin dato previo' : formatPorcentaje(n)
}

function colorVar(n: number | null): [number, number, number] {
  if (n === null) return GRIS
  return n >= 0 ? VERDE : ROSA
}

/** Gráfico de barras agrupadas (año actual vs. anterior) por mes, para la portada. */
function dibujarBarrasMensuales(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  serieActual: number[],
  serieAnterior: number[],
  anioActual: number,
  anioAnterior: number,
) {
  const max = Math.max(...serieActual, ...serieAnterior, 1)
  const n = serieActual.length
  const gap = 3.5
  const grupoW = (w - gap * (n - 1)) / n
  const barW = grupoW / 2 - 0.6

  doc.setDrawColor(...GRIS_CLARO)
  doc.setLineWidth(0.2)
  for (let i = 0; i <= 4; i++) {
    const ly = y + h - (h * i) / 4
    doc.line(x, ly, x + w, ly)
  }

  for (let i = 0; i < n; i++) {
    const gx = x + i * (grupoW + gap)
    const hA = Math.max((serieAnterior[i] / max) * h, serieAnterior[i] > 0 ? 0.5 : 0)
    const hB = Math.max((serieActual[i] / max) * h, serieActual[i] > 0 ? 0.5 : 0)
    doc.setFillColor(...GRIS_CLARO)
    doc.rect(gx, y + h - hA, barW, hA, 'F')
    dibujarDegradado(doc, gx + barW + 1.2, y + h - hB, barW, hB, AMBAR, ROJO)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...TEXTO)
    doc.text(NOMBRES_MES_CORTO[i], gx + grupoW / 2, y + h + 5, { align: 'center' })
  }

  // Leyenda
  const ly = y - 4
  doc.setFillColor(...GRIS_CLARO)
  doc.rect(x, ly - 2.6, 3.5, 3.5, 'F')
  doc.setFontSize(7.5)
  doc.setTextColor(...GRIS)
  doc.text(String(anioAnterior), x + 5, ly)
  dibujarDegradado(doc, x + 22, ly - 2.6, 3.5, 3.5, AMBAR, ROJO)
  doc.setTextColor(...ROJO)
  doc.text(String(anioActual), x + 27, ly)
}

interface ColumnaTabla {
  label: string
  w: number
  align?: 'left' | 'right' | 'center'
}

/** Tabla simple con encabezado rojo y filas intercaladas — mismo estilo que el Informe
 * Especial. Devuelve la posición Y final. */
function dibujarTabla(doc: jsPDF, x: number, y: number, w: number, cols: ColumnaTabla[], filas: string[][], colorEncabezado: [number, number, number] = ROJO): number {
  doc.setFillColor(...colorEncabezado)
  doc.roundedRect(x, y, w, 7.5, 1.2, 1.2, 'F')
  doc.rect(x, y + 3.75, w, 3.75, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.3)
  doc.setTextColor(255, 255, 255)
  let cx = x
  for (const c of cols) {
    doc.text(c.label, cx + 2, y + 5, { maxWidth: c.w - 3 })
    cx += c.w
  }
  y += 7.5
  const rowH = 6.1
  filas.forEach((fila, i) => {
    if (i % 2 === 1) {
      doc.setFillColor(...GRIS_CLARO)
      doc.rect(x, y, w, rowH, 'F')
    }
    cx = x
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...TEXTO)
    fila.forEach((val, j) => {
      const c = cols[j]
      const align = c.align ?? 'left'
      const tx = align === 'right' ? cx + c.w - 2 : align === 'center' ? cx + c.w / 2 : cx + 2
      doc.text(val, tx, y + 4.2, { maxWidth: c.w - 3, align })
      cx += c.w
    })
    y += rowH
  })
  return y
}

/** Tarjeta de cuadrante FODA: título + viñetas, dentro de un recuadro de color. */
function dibujarCuadranteFoda(doc: jsPDF, x: number, y: number, w: number, h: number, titulo: string, color: [number, number, number], colorClaro: [number, number, number], bullets: string[]) {
  doc.setFillColor(...colorClaro)
  doc.roundedRect(x, y, w, h, 2, 2, 'F')
  doc.setFillColor(...color)
  doc.roundedRect(x, y, w, 7, 2, 2, 'F')
  doc.rect(x, y + 3.5, w, 3.5, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(255, 255, 255)
  doc.text(titulo, x + w / 2, y + 5, { align: 'center' })

  let ty = y + 12
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.6)
  doc.setTextColor(...TEXTO)
  for (const b of bullets) {
    const lineas = doc.splitTextToSize(`•  ${b}`, w - 7)
    doc.text(lineas, x + 3.5, ty)
    ty += lineas.length * 3.65 + 2
  }
}

/** Genera el PDF del informe anual pastoral (FODA + balance de reuniones) y lo descarga. */
export async function generarInformeAnual(reuniones: ReunionAgregada[]): Promise<void> {
  const a = construirAnalisis(reuniones)
  const logo = await cargarImagen('/logo-ictue.jpg')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const M = 16
  const W = 210 - M * 2
  const nombreMesCorte = NOMBRES_MES[a.mesCorte - 1]
  const hoy = new Date()
  const fechaGen = hoy.toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })

  const ministeriosSecundarios = a.areas.filter((ar) => !ar.esPrincipal)
  const durmientes = ministeriosSecundarios.filter((ar) => ar.actual === 0 && ar.anterior > 0).sort((x, y) => y.anterior - x.anterior)
  const emergentes = ministeriosSecundarios.filter((ar) => ar.anterior === 0 && ar.actual > 0).sort((x, y) => y.actual - x.actual)
  const enCrecimiento = ministeriosSecundarios.filter((ar) => ar.variacion !== null && ar.variacion >= 15 && ar.anterior > 0).sort((x, y) => (y.variacion ?? 0) - (x.variacion ?? 0))
  const enBaja = ministeriosSecundarios.filter((ar) => ar.variacion !== null && ar.variacion <= -15 && ar.anterior > 0).sort((x, y) => (x.variacion ?? 0) - (y.variacion ?? 0))
  const top2Expositores = a.expositores.slice(0, 2)
  const concentracionTop2 = top2Expositores.reduce((acc, e) => acc + e.parte, 0)
  const slotsEnBaja = a.slots.filter((s) => s.variacion !== null && s.variacion < -5).sort((x, y) => (x.variacion ?? 0) - (y.variacion ?? 0))
  const slotsEnAlza = a.slots.filter((s) => s.variacion !== null && s.variacion >= 5).sort((x, y) => (y.variacion ?? 0) - (x.variacion ?? 0))
  const pctSinDatoPrincipal = a.totalReunionesPrincipalConDato + a.totalReunionesPrincipalSinDato > 0
    ? (a.totalReunionesPrincipalSinDato / (a.totalReunionesPrincipalConDato + a.totalReunionesPrincipalSinDato)) * 100
    : 0

  // ============================= PÁGINA 1 — PORTADA Y BALANCE GENERAL =============================
  dibujarEncabezadoMarca(doc, logo, M, 'INFORME ANUAL PASTORAL', fechaGen)
  let y = 26 + 9

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...ROJO)
  doc.text(`Balance Enero–${nombreMesCorte} ${a.anioActual}`, M, y)
  y += 5.5
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8.5)
  doc.setTextColor(...GRIS)
  doc.text(
    `Una mirada pastoral a lo que Dios ha hecho en estos ${a.mesCorte} meses, comparando cada cifra con el mismo tramo de ${a.anioAnterior}, para terminar bien el año que queda por delante.`,
    M,
    y,
    { maxWidth: W },
  )
  y += 9

  // KPIs
  const kpiY = y
  const kpiH = 22
  const kpis = [
    { valor: formatNumero(a.totalActual), label: 'Asistencia total (todas las áreas)', sub: formatVar(a.variacionTotal), subColor: colorVar(a.variacionTotal) },
    { valor: formatNumero(a.areaPrincipal?.actual ?? 0), label: 'Asistencia culto principal (REUNION)', sub: formatVar(a.areaPrincipal?.variacion ?? null), subColor: colorVar(a.areaPrincipal?.variacion ?? null) },
    { valor: `${durmientes.length}`, label: 'Ministerios sin actividad este año', sub: durmientes.length > 0 ? 'requieren visita pastoral' : 'todos activos', subColor: durmientes.length > 0 ? ROSA : VERDE },
    { valor: `${(100 - pctSinDatoPrincipal).toFixed(0)}%`, label: 'Reuniones principales con dato registrado', sub: pctSinDatoPrincipal > 5 ? 'hay registros pendientes' : 'buen registro', subColor: pctSinDatoPrincipal > 5 ? AMBAR : VERDE },
  ]
  const kpiW = (W - 9) / 4
  kpis.forEach((k, i) => {
    const kx = M + i * (kpiW + 3)
    doc.setFillColor(...GRIS_CLARO)
    doc.roundedRect(kx, kpiY, kpiW, kpiH, 2, 2, 'F')
    doc.setFillColor(...ROJO)
    doc.rect(kx, kpiY, kpiW, 1.3, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(14)
    doc.setTextColor(...ROJO)
    doc.text(k.valor, kx + kpiW / 2, kpiY + 9, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.6)
    doc.setTextColor(...TEXTO)
    doc.text(k.label, kx + kpiW / 2, kpiY + 13.5, { align: 'center', maxWidth: kpiW - 4 })
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.setTextColor(...k.subColor)
    doc.text(k.sub, kx + kpiW / 2, kpiY + 19.3, { align: 'center', maxWidth: kpiW - 4 })
  })
  y = kpiY + kpiH + 10

  // Gráfico mensual
  tituloSeccion(doc, `Asistencia por mes — ${a.anioActual} vs. ${a.anioAnterior}`, M, y)
  y += 8
  dibujarBarrasMensuales(doc, M, y, W, 38, a.serieMensualActual, a.serieMensualAnterior, a.anioActual, a.anioAnterior)
  y += 38 + 11

  // Lectura pastoral breve
  tituloSeccion(doc, 'Cómo leer este número', M, y)
  y += 6.5
  const fraseGeneral = a.variacionTotal === null
    ? 'Este año no tenemos un punto de comparación completo con el anterior, así que miremos hacia adelante con fe y sigamos registrando cada reunión con fidelidad.'
    : a.variacionTotal >= 0
      ? `La asistencia general de la iglesia creció ${formatPorcentaje(a.variacionTotal)} frente al mismo tramo de ${a.anioAnterior}. Es una buena noticia, y como pastores sabemos que detrás de cada número hay una familia, un joven, un niño que Dios está cuidando.`
      : `La asistencia general bajó ${formatPorcentaje(a.variacionTotal)} frente al mismo tramo de ${a.anioAnterior}. No es una cifra para alarmarnos ni para ignorar: es una invitación a mirar con cuidado DÓNDE está la baja antes de sacar conclusiones apresuradas.`
  const fraseDetalle = a.areaPrincipal
    ? `Lo más importante: el culto principal (REUNION) ${a.areaPrincipal.variacion !== null && a.areaPrincipal.variacion >= 0 ? `se mantiene firme, con ${formatPorcentaje(a.areaPrincipal.variacion)}` : `muestra ${formatPorcentaje(a.areaPrincipal.variacion)}`} — el corazón de nuestra congregación sigue latiendo. ${durmientes.length > 0 ? `La mayor parte de la variación total viene de ${durmientes.length} ministerio(s) que dejaron de reportar actividad este año (ver el análisis FODA en la página siguiente), no de una caída generalizada.` : ''}`
    : ''
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...TEXTO)
  for (const frase of [fraseGeneral, fraseDetalle].filter(Boolean)) {
    const lineas = doc.splitTextToSize(frase, W)
    doc.text(lineas, M, y)
    y += lineas.length * 4.3 + 2.5
  }

  dibujarPie(doc, M, W, `Año a la fecha = enero–${nombreMesCorte.toLowerCase()}, comparado contra el mismo tramo de ${a.anioAnterior} para una comparación pareja entre años. "REUNION" es el área que agrupa el culto principal (congregación general).`)

  // ============================= PÁGINA 2 — FODA =============================
  nuevaPagina(doc)
  dibujarEncabezadoMarca(doc, logo, M, 'INFORME ANUAL PASTORAL', fechaGen)
  y = 26 + 9
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...ROJO)
  doc.text('Análisis FODA del momento actual', M, y)
  y += 5
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8)
  doc.setTextColor(...GRIS)
  doc.text('Fortalezas y debilidades son internas a la iglesia; oportunidades y amenazas vienen de lo que está pasando alrededor nuestro.', M, y, { maxWidth: W })
  y += 7

  const fortalezas: string[] = []
  if (a.areaPrincipal && a.areaPrincipal.variacion !== null && a.areaPrincipal.variacion >= -3) {
    fortalezas.push(`El culto principal se mantiene sólido: ${formatNumero(a.areaPrincipal.actual)} asistentes acumulados (${formatVar(a.areaPrincipal.variacion)} vs. ${a.anioAnterior}). La columna vertebral de la iglesia está firme.`)
  }
  if (slotsEnAlza.length > 0) {
    fortalezas.push(`${slotsEnAlza.map((s) => `${s.etiqueta} (${formatVar(s.variacion)})`).join(' y ')} vienen en alza — son horarios donde la gente está respondiendo bien a lo que se está haciendo.`)
  }
  if (enCrecimiento.length > 0) {
    fortalezas.push(`${enCrecimiento.map((ar) => `${ar.areaNombre} (${formatVar(ar.variacion)})`).join(', ')} ${enCrecimiento.length === 1 ? 'está creciendo' : 'están creciendo'} con fuerza: hay liderazgo joven y motivado dando fruto.`)
  }
  if (emergentes.length > 0) {
    fortalezas.push(`${emergentes.map((ar) => ar.areaNombre).join(', ')} ${emergentes.length === 1 ? 'nació' : 'nacieron'} este año y ya suma ${formatNumero(emergentes.reduce((s, ar) => s + ar.actual, 0))} asistencias — nuevas puertas que Dios está abriendo.`)
  }
  if (fortalezas.length === 0) fortalezas.push('El equipo pastoral sigue presente y registrando la asistencia reunión a reunión, base indispensable para cuidar a la congregación con datos reales.')

  const debilidades: string[] = []
  if (durmientes.length > 0) {
    debilidades.push(`${durmientes.map((ar) => ar.areaNombre).join(', ')} ${durmientes.length === 1 ? 'dejó' : 'dejaron'} de reportar actividad este año (sumaban ${formatNumero(durmientes.reduce((s, ar) => s + ar.anterior, 0))} asistencias en ${a.anioAnterior}). Son ovejas que no debemos dejar de buscar.`)
  }
  if (top2Expositores.length >= 2 && concentracionTop2 >= 0.6) {
    debilidades.push(`${(concentracionTop2 * 100).toFixed(0)}% de las predicaciones del culto principal están concentradas en ${top2Expositores.map((e) => e.nombre).join(' y ')}. Es una fortaleza hoy, pero un riesgo si alguno de los dos no puede estar disponible.`)
  }
  if (pctSinDatoPrincipal > 5) {
    debilidades.push(`${pctSinDatoPrincipal.toFixed(0)}% de las reuniones principales de este año quedaron sin el dato de asistencia registrado — sin ese número, es más difícil cuidar bien a la congregación.`)
  }
  if (enBaja.length > 0) {
    debilidades.push(`${enBaja.map((ar) => `${ar.areaNombre} (${formatVar(ar.variacion)})`).join(', ')} ${enBaja.length === 1 ? 'viene a la baja' : 'vienen a la baja'} y conviene conversar pronto con sus líderes.`)
  }
  if (debilidades.length === 0) debilidades.push('No se detectan debilidades internas relevantes en los datos de este año — buena señal de salud organizacional.')

  const oportunidades: string[] = []
  oportunidades.push('Especial de Navidad (diciembre) es, año a año, una de las mejores puertas de entrada para visitas e invitados — noviembre es el mes clave para organizar la invitación masiva.')
  if (emergentes.length > 0 || enCrecimiento.length > 0) {
    oportunidades.push(`${[...enCrecimiento, ...emergentes].map((ar) => ar.areaNombre).slice(0, 2).join(' y ')} tienen el impulso para convertirse en la próxima gran puerta de crecimiento si se les da más recursos y visibilidad antes de fin de año.`)
  }
  if (durmientes.length > 0) {
    oportunidades.push(`Relanzar ${durmientes[0].areaNombre} con un nuevo liderazgo puede recuperar una base de personas que ya conocía la iglesia — es más fácil reactivar que empezar de cero.`)
  }
  oportunidades.push('Noviembre y diciembre son meses donde las familias buscan comunidad: una buena estrategia de seguimiento a quienes visitaron la Fiesta de la Luz (31-oct) puede traducirse en nuevas familias integradas antes de fin de año.')

  const amenazas: string[] = []
  if (slotsEnBaja.length > 0) {
    amenazas.push(`${slotsEnBaja.map((s) => `${s.etiqueta} (${formatVar(s.variacion)})`).join(' y ')} muestran una tendencia a la baja — si no se atiende, puede extenderse a otros horarios.`)
  }
  if (top2Expositores.length >= 2 && concentracionTop2 >= 0.6) {
    amenazas.push('La dependencia de pocos predicadores es, a mediano plazo, un riesgo de desgaste pastoral y de que la congregación no desarrolle otras voces.')
  }
  amenazas.push(`Diciembre trae vacaciones de verano: es el mes donde históricamente más cuesta sostener la asistencia regular — conviene anticipar la comunicación con la congregación.`)
  if (durmientes.length >= 2) {
    amenazas.push(`Con ${durmientes.length} ministerios ya sin actividad, existe el riesgo de que la percepción de "pocas puertas de servicio" aleje a quienes buscan involucrarse más allá del culto principal.`)
  }

  const cuadH = 68
  const cuadW = (W - 6) / 2
  dibujarCuadranteFoda(doc, M, y, cuadW, cuadH, 'FORTALEZAS', VERDE, VERDE_CLARO, fortalezas.slice(0, 4))
  dibujarCuadranteFoda(doc, M + cuadW + 6, y, cuadW, cuadH, 'OPORTUNIDADES', AZUL, AZUL_CLARO, oportunidades.slice(0, 4))
  y += cuadH + 6
  dibujarCuadranteFoda(doc, M, y, cuadW, cuadH, 'DEBILIDADES', AMBAR, AMBAR_CLARO, debilidades.slice(0, 4))
  dibujarCuadranteFoda(doc, M + cuadW + 6, y, cuadW, cuadH, 'AMENAZAS', ROSA, ROSA_CLARO, amenazas.slice(0, 4))

  dibujarPie(doc, M, W, 'Fortalezas/Debilidades: factores internos de la iglesia. Oportunidades/Amenazas: factores externos o de temporada que pueden favorecer o dificultar el trabajo pastoral.')

  // ============================= PÁGINA 3 — REUNIONES Y MINISTERIOS =============================
  nuevaPagina(doc)
  dibujarEncabezadoMarca(doc, logo, M, 'INFORME ANUAL PASTORAL', fechaGen)
  y = 26 + 9
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...ROJO)
  doc.text('Nuestras reuniones, una por una', M, y)
  y += 7

  tituloSeccion(doc, 'Reuniones recurrentes de la semana', M, y)
  y += 6
  const colsSlot: ColumnaTabla[] = [
    { label: 'Reunión', w: 46 },
    { label: `${a.anioActual} (ene-${nombreMesCorte.slice(0, 3).toLowerCase()})`, w: 44, align: 'right' },
    { label: `${a.anioAnterior} (mismo tramo)`, w: 44, align: 'right' },
    { label: 'Variación', w: W - 46 - 44 - 44 },
  ]
  const filasSlot = a.slots.map((s) => [s.etiqueta, formatNumero(s.actual), formatNumero(s.anterior), formatVar(s.variacion)])
  y = dibujarTabla(doc, M, y, W, colsSlot, filasSlot)
  y += 3
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7)
  doc.setTextColor(...GRIS)
  doc.text('Se excluyen eventos puntuales (conferencias, vigilias, cultos especiales) que no forman parte del calendario semanal regular.', M, y, { maxWidth: W })
  y += 9

  tituloSeccion(doc, 'Ministerios y grupos', M, y)
  y += 6
  const colsMin: ColumnaTabla[] = [
    { label: 'Ministerio', w: 44 },
    { label: `${a.anioActual}`, w: 30, align: 'right' },
    { label: `${a.anioAnterior}`, w: 30, align: 'right' },
    { label: 'Variación', w: 28, align: 'right' },
    { label: 'Estado', w: W - 44 - 30 - 30 - 28 },
  ]
  const filasMin = ministeriosSecundarios
    .sort((x, y2) => y2.actual - x.actual)
    .map((ar) => {
      const estado = ar.actual === 0 && ar.anterior > 0
        ? 'Sin actividad este año'
        : ar.anterior === 0 && ar.actual > 0
          ? 'Nuevo este año'
          : ar.variacion !== null && ar.variacion >= 15
            ? 'En crecimiento'
            : ar.variacion !== null && ar.variacion <= -15
              ? 'Requiere atención'
              : 'Estable'
      return [ar.areaNombre, formatNumero(ar.actual), formatNumero(ar.anterior), formatVar(ar.variacion), estado]
    })
  y = dibujarTabla(doc, M, y, W, colsMin, filasMin)
  y += 9

  if (a.expositores.length > 0) {
    tituloSeccion(doc, 'Quiénes predicaron en el culto principal', M, y)
    y += 6
    const colsExp: ColumnaTabla[] = [
      { label: 'Expositor', w: 70 },
      { label: 'Reuniones', w: 34, align: 'right' },
      { label: 'Asistencia total', w: 38, align: 'right' },
      { label: '% del total', w: W - 70 - 34 - 38 },
    ]
    const filasExp = a.expositores.slice(0, 6).map((e) => [e.nombre, String(e.reuniones), formatNumero(e.total), `${(e.parte * 100).toFixed(0)}%`])
    y = dibujarTabla(doc, M, y, W, colsExp, filasExp)
  }

  dibujarPie(doc, M, W, '"Variación" compara enero-' + nombreMesCorte.toLowerCase() + ' del año en curso contra el mismo tramo del año anterior. Un ministerio sin dato en ambos años no aparece en la tabla.')

  // ============================= PÁGINA 4 — RECOMENDACIONES =============================
  nuevaPagina(doc)
  dibujarEncabezadoMarca(doc, logo, M, 'INFORME ANUAL PASTORAL', fechaGen)
  y = 26 + 9
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...ROJO)
  doc.text(`Lo que sigue: acciones para Noviembre y Diciembre de ${a.anioActual}`, M, y, { maxWidth: W })
  y += 10

  const recomendaciones: { titulo: string; texto: string }[] = []
  if (durmientes.length > 0) {
    recomendaciones.push({
      titulo: `Visitar y reactivar: ${durmientes.map((ar) => ar.areaNombre).join(', ')}`,
      texto: `Agendemos una conversación pastoral con quienes antes lideraban o participaban en ${durmientes.length === 1 ? 'este ministerio' : 'estos ministerios'} antes de que termine el año. Muchas veces una pausa se convierte en abandono solo porque nadie preguntó qué pasó.`,
    })
  }
  recomendaciones.push({
    titulo: 'Capitalizar la Fiesta de la Luz (31-oct) con seguimiento inmediato',
    texto: 'Noviembre es la ventana de oro para contactar a cada familia o visita nueva que llegó a la Fiesta de la Luz. Un llamado o visita en las próximas dos semanas puede ser la diferencia entre una visita única y una familia integrada.',
  })
  if (enCrecimiento.length > 0 || emergentes.length > 0) {
    recomendaciones.push({
      titulo: `Invertir en el impulso de ${[...enCrecimiento, ...emergentes].map((ar) => ar.areaNombre).slice(0, 2).join(' y ')}`,
      texto: 'Cuando un ministerio está creciendo es el mejor momento para darle más recursos, visibilidad en el anuncio del culto y nuevos líderes en entrenamiento — no para "dejarlo tranquilo porque le está yendo bien".',
    })
  }
  if (top2Expositores.length >= 2 && concentracionTop2 >= 0.6) {
    recomendaciones.push({
      titulo: 'Abrir el púlpito a más voces',
      texto: `Con ${(concentracionTop2 * 100).toFixed(0)}% de las predicaciones concentradas en dos personas, noviembre-diciembre es un buen momento para invitar a otros líderes a predicar al menos una vez — cuida a los que predican y fortalece a la iglesia con nuevas voces.`,
    })
  }
  if (slotsEnBaja.length > 0) {
    recomendaciones.push({
      titulo: `Reforzar ${slotsEnBaja.map((s) => s.etiqueta).join(' y ')}`,
      texto: 'Antes de cambiar el formato, conversemos con quienes asistían antes y ya no vienen: casi siempre la causa es pastoral (una necesidad, una ofensa, un cambio de etapa de vida), no solo de horario o programa.',
    })
  }
  recomendaciones.push({
    titulo: 'Preparar bien el Especial de Navidad',
    texto: 'Es históricamente una de las reuniones de mayor convocatoria del año — ideal para invitar a quienes se han alejado durante el año y para cerrar con una nota de esperanza y gratitud junto a toda la congregación.',
  })
  if (pctSinDatoPrincipal > 5) {
    recomendaciones.push({
      titulo: 'Afinar el registro de asistencia',
      texto: `${pctSinDatoPrincipal.toFixed(0)}% de las reuniones principales de este año quedaron sin dato. Pidamos a los encargados de conteo que registren la asistencia reunión a reunión — es la única forma de que el próximo informe sea aún más preciso.`,
    })
  }

  for (const r of recomendaciones.slice(0, 6)) {
    doc.setFillColor(...ROJO)
    doc.circle(M + 2, y - 1.3, 2, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...ROJO)
    doc.text(r.titulo, M + 7, y, { maxWidth: W - 7 })
    const tituloLineas = doc.splitTextToSize(r.titulo, W - 7).length
    y += tituloLineas * 4.6 + 1
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.6)
    doc.setTextColor(...TEXTO)
    const lineas = doc.splitTextToSize(r.texto, W - 7)
    doc.text(lineas, M + 7, y)
    y += lineas.length * 4 + 6.5
  }

  dibujarPie(doc, M, W, 'Recomendaciones generadas a partir de las tendencias reales de asistencia del año — una guía para la oración y la planificación pastoral, no un reemplazo del discernimiento del liderazgo.')

  // ============================= PÁGINA 5 — PALABRA PASTORAL DE CIERRE =============================
  nuevaPagina(doc)
  dibujarEncabezadoMarca(doc, logo, M, 'INFORME ANUAL PASTORAL', fechaGen)
  y = 26 + 14

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...ROJO)
  doc.text('Una palabra antes de cerrar el año', M, y, { maxWidth: W })
  y += 11

  doc.setFillColor(...GRIS_CLARO)
  doc.roundedRect(M, y, W, 1.3, 1, 1, 'F')
  y += 9

  const parrafos = [
    `Han pasado ${a.mesCorte} meses de ${a.anioActual}, y detrás de cada número de este informe hay un rostro, una familia, un niño o un joven que Dios ha puesto bajo nuestro cuidado. Los datos no reemplazan el discernimiento pastoral: lo afirman o lo desafían, y hoy nos muestran una iglesia con un culto principal firme, algunos ministerios floreciendo y otros que necesitan nuestra visita antes de que termine el año.`,
    `${durmientes.length > 0 ? `No veamos los ministerios sin actividad como un fracaso, sino como una lista de personas a las que todavía podemos ir a buscar. ` : ''}Lo que viene en noviembre y diciembre — la Fiesta de la Luz ya celebrada, el Especial de Navidad por venir — son oportunidades que Dios pone en nuestras manos para terminar el año sembrando, no solo contando.`,
    'Que cada reunión, grande o pequeña, en alza o en baja, nos recuerde que el llamado no es a administrar números sino a pastorear personas. Sigamos firmes, sigamos orando los unos por los otros, y confiemos en que el Señor de la iglesia sigue edificando lo que a nosotros nos corresponde cuidar.',
  ]
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...TEXTO)
  for (const p of parrafos) {
    const lineas = doc.splitTextToSize(p, W)
    doc.text(lineas, M, y)
    y += lineas.length * 5.1 + 5
  }

  y += 4
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9.5)
  doc.setTextColor(...ROJO)
  doc.text('"Apacienta mis ovejas." — Juan 21:17', M, y)
  y += 14

  tituloSeccion(doc, 'Nota metodológica', M, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(...GRIS)
  const metodologia = [
    `Todas las cifras de este informe se calculan automáticamente a partir de la asistencia registrada en la app ICTUE, comparando enero-${nombreMesCorte.toLowerCase()} de ${a.anioActual} contra el mismo tramo de ${a.anioAnterior}.`,
    'Las reuniones recurrentes (martes, jueves, domingo mañana y domingo tarde) se calculan sumando por fecha calendario, para que un cambio de horario o la fusión de dos servicios no se confunda con crecimiento o caída real.',
    'Los ministerios y el culto principal se calculan sumando la asistencia registrada por área; una variación "sin dato previo" indica un ministerio nuevo sin historial comparable.',
  ]
  for (const m of metodologia) {
    const lineas = doc.splitTextToSize(`•  ${m}`, W)
    doc.text(lineas, M, y)
    y += lineas.length * 3.9 + 2
  }

  dibujarPie(doc, M, W, `Informe generado automáticamente el ${fechaGen} a partir de los datos de la app ICTUE — vuelve a generarlo cuando quieras con la información más reciente.`)

  doc.save(`Informe_Anual_Pastoral_${a.anioActual}.pdf`)
}
