// Generador del "Informe Especial" — Fiesta de la Luz 2023-2026.
//
// Pensado para regenerarse solo: busca la reunión con observaciones "Fiesta de la Luz"
// de cada año directo en los datos ya cargados (sin llamadas extra a Supabase). Si el año
// en curso todavía no tiene el dato real ingresado, usa una asistencia ASUMIDA (ver
// ASISTENCIA_ESTIMADA_HOY) y lo marca claramente como estimado en todo el informe — apenas
// se ingrese la asistencia real del día, el botón "Informe Especial" vuelve a generar el
// PDF con el número real, sin tocar este código.
//
// El encabezado reutiliza la identidad visual de la app (degradado rojo→naranja del hero,
// logo circular de ICTUE) — ver LOOK_AND_FEEL.md.
import jsPDF from 'jspdf'
import type { ReunionAgregada } from './aggregate'
import { formatNumero } from './format'

/** Asistencia asumida para el año en curso mientras no se haya ingresado el dato real
 * (pedido explícito 2026-10-31: "asume que la asistencia de hoy serán 7500 personas"). */
const ASISTENCIA_ESTIMADA_HOY = 7500
const ANIOS = [2023, 2024, 2025, 2026]

const ROJO: [number, number, number] = [220, 38, 38] // red-600
const NARANJA: [number, number, number] = [234, 88, 12] // orange-600 — extremo del degradado del hero
const ROJO_CLARO: [number, number, number] = [254, 226, 226] // red-100, para texto secundario sobre el header
const AMBAR: [number, number, number] = [180, 83, 9]
const AMBAR_CLARO: [number, number, number] = [254, 243, 199]
const GRIS: [number, number, number] = [120, 113, 108]
const GRIS_CLARO: [number, number, number] = [245, 245, 244]
const TEXTO: [number, number, number] = [31, 41, 55]

interface DatoAnual {
  anio: number
  fecha: string | null
  asistentes: number | null
  esEstimado: boolean
}

function esFiestaDeLaLuz(r: ReunionAgregada): boolean {
  return (r.observaciones ?? '').toLowerCase().includes('fiesta de la luz')
}

function totalReunion(r: ReunionAgregada): number {
  let total = 0
  for (const a of r.areas.values()) if (a.cantidad !== null) total += a.cantidad
  return total
}

function pct(a: number, b: number): number | null {
  return a > 0 ? (b - a) / a : null
}

/** Arma los datos crudos (por año) a partir de las reuniones ya cargadas en la app. */
function construirDatos(reuniones: ReunionAgregada[]) {
  const hoyAnio = new Date().getFullYear()

  const datos: DatoAnual[] = ANIOS.map((anio) => {
    const reunion = reuniones.find((r) => r.anio === anio && esFiestaDeLaLuz(r))
    if (reunion) return { anio, fecha: reunion.fecha, asistentes: totalReunion(reunion), esEstimado: false }
    if (anio === hoyAnio) {
      const hoy = new Date()
      const fechaHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
      return { anio, fecha: fechaHoy, asistentes: ASISTENCIA_ESTIMADA_HOY, esEstimado: true }
    }
    return { anio, fecha: null, asistentes: null, esEstimado: false }
  })

  // Ventana ago-oct de cada año (todas las áreas) — único tramo con datos completos en
  // los 4 años, ya que el histórico recién empieza en agosto de 2023.
  const totalesIglesia = new Map<number, number>()
  for (const anio of ANIOS) {
    const desde = `${anio}-08-01`
    const hasta = `${anio}-10-31`
    let total = 0
    for (const r of reuniones) {
      if (r.fecha < desde || r.fecha > hasta) continue
      total += totalReunion(r)
    }
    totalesIglesia.set(anio, total)
  }

  // Crecimiento vs. el último año CON dato (salta 2025, que no tuvo evento).
  const crecimientos = new Map<number, number | null>()
  let ultimoConDato: number | null = null
  for (const d of datos) {
    if (d.asistentes === null) {
      crecimientos.set(d.anio, null)
      continue
    }
    crecimientos.set(d.anio, ultimoConDato !== null ? pct(ultimoConDato, d.asistentes) : null)
    ultimoConDato = d.asistentes
  }

  const impactos = new Map<number, number | null>()
  for (const d of datos) {
    const totalIglesia = totalesIglesia.get(d.anio) ?? 0
    impactos.set(d.anio, d.asistentes !== null && totalIglesia > 0 ? d.asistentes / totalIglesia : null)
  }

  return { datos, totalesIglesia, crecimientos, impactos }
}

/** Carga una imagen del /public como `HTMLImageElement`, lista para `doc.addImage()`. */
function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null) // sin logo no se rompe el informe, solo se omite
    img.src = src
  })
}

/** Rectángulo relleno con un degradado horizontal lineal entre dos colores (jsPDF no
 * soporta degradados nativos: se simula con muchas franjas verticales angostas). */
function dibujarDegradado(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  colorA: [number, number, number],
  colorB: [number, number, number],
) {
  const pasos = 90
  const pasoW = w / pasos
  for (let i = 0; i < pasos; i++) {
    const t = i / (pasos - 1)
    const r = Math.round(colorA[0] + (colorB[0] - colorA[0]) * t)
    const g = Math.round(colorA[1] + (colorB[1] - colorA[1]) * t)
    const b = Math.round(colorA[2] + (colorB[2] - colorA[2]) * t)
    doc.setFillColor(r, g, b)
    doc.rect(x + i * pasoW, y, pasoW + 0.6, h, 'F')
  }
}

/** Logo recortado en círculo (mismo tratamiento que `rounded-full object-cover` en la
 * app, para disimular el fondo cuadriculado del jpg fuera del círculo). */
function dibujarLogoCircular(doc: jsPDF, img: HTMLImageElement, cx: number, cy: number, r: number) {
  doc.saveGraphicsState()
  doc.setFillColor(255, 255, 255)
  doc.circle(cx, cy, r, 'F')
  doc.circle(cx, cy, r, null)
  doc.clip()
  doc.discardPath()
  doc.addImage(img, 'JPEG', cx - r, cy - r, r * 2, r * 2)
  doc.restoreGraphicsState()
}

/** Encabezado de sección: barra roja de acento + título — reemplaza el antiguo bloque
 * gris plano por algo más cercano a las tarjetas de la app. */
function tituloSeccion(doc: jsPDF, texto: string, x: number, y: number) {
  doc.setFillColor(...ROJO)
  doc.rect(x, y - 4.2, 1.3, 5.6, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11.5)
  doc.setTextColor(...TEXTO)
  doc.text(texto, x + 4, y)
}

function dibujarBarras(doc: jsPDF, x: number, y: number, w: number, h: number, datos: DatoAnual[]) {
  const max = Math.max(...datos.map((d) => d.asistentes ?? 0), 1)
  const n = datos.length
  const gap = 9
  const barW = (w - gap * (n - 1)) / n
  doc.setDrawColor(...GRIS_CLARO)
  doc.setLineWidth(0.2)
  for (let i = 0; i <= 4; i++) {
    const ly = y + h - (h * i) / 4
    doc.line(x, ly, x + w, ly)
  }
  datos.forEach((d, i) => {
    const bx = x + i * (barW + gap)
    const val = d.asistentes ?? 0
    const barH = Math.max((val / max) * h, 0.1)
    const by = y + h - barH
    if (d.esEstimado) {
      doc.setFillColor(...AMBAR_CLARO)
      doc.setDrawColor(...AMBAR)
      doc.setLineWidth(0.6)
      doc.roundedRect(bx, by, barW, barH, 1.4, 1.4, 'FD')
    } else if (d.asistentes !== null) {
      dibujarDegradado(doc, bx, by, barW, barH, NARANJA, ROJO)
    }
    doc.setFontSize(9.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...(d.esEstimado ? AMBAR : TEXTO))
    if (d.asistentes !== null) {
      doc.text(formatNumero(val) + (d.esEstimado ? ' (est.)' : ''), bx + barW / 2, by - 2.2, { align: 'center' })
    } else {
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(9)
      doc.setTextColor(...GRIS)
      doc.text('sin evento', bx + barW / 2, y + h - 2, { align: 'center' })
    }
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(...TEXTO)
    doc.text(String(d.anio), bx + barW / 2, y + h + 6.5, { align: 'center' })
  })
}

/** Genera el PDF de una página y lo descarga en el navegador. */
export async function generarInformeFiestaLuz(reuniones: ReunionAgregada[]): Promise<void> {
  const { datos, totalesIglesia, crecimientos, impactos } = construirDatos(reuniones)
  const logo = await cargarImagen('/logo-ictue.jpg')

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const M = 16
  const W = 210 - M * 2
  let y: number

  // --- Encabezado de marca (degradado + logo, igual que el hero de la app) ---
  const HEADER_H = 26
  dibujarDegradado(doc, 0, 0, 210, HEADER_H, ROJO, NARANJA)
  if (logo) dibujarLogoCircular(doc, logo, M + 8, HEADER_H / 2, 8)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(255, 255, 255)
  doc.text('ICTUE', M + (logo ? 20 : 0), HEADER_H / 2 - 1.5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...ROJO_CLARO)
  doc.text('Iglesia Cristo Tu Única Esperanza', M + (logo ? 20 : 0), HEADER_H / 2 + 3.5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(255, 255, 255)
  doc.text('INFORME ESPECIAL', 210 - M, 10, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...ROJO_CLARO)
  const hoy = new Date()
  const fechaGen = hoy.toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })
  doc.text(fechaGen, 210 - M, 15, { align: 'right' })

  y = HEADER_H + 9

  // --- Título del informe ---
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.setTextColor(...ROJO)
  doc.text('Fiesta de la Luz 2023–2026', M, y)
  y += 5.5
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8.5)
  doc.setTextColor(...GRIS)
  doc.text(
    'Impacto y crecimiento del evento, año a año, frente a la asistencia total de la iglesia (todas las áreas) en la ventana agosto-octubre de cada año.',
    M,
    y,
    { maxWidth: W },
  )
  y += 7

  const tieneEstimado = datos.some((d) => d.esEstimado)
  if (tieneEstimado) {
    doc.setFillColor(...AMBAR_CLARO)
    doc.roundedRect(M, y, W, 7.5, 1.5, 1.5, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...AMBAR)
    doc.text(
      `AVISO: la asistencia de ${datos.find((d) => d.esEstimado)?.anio} es un valor ESTIMADO (${formatNumero(ASISTENCIA_ESTIMADA_HOY)}) mientras se ingresa el dato real del día — este informe se actualiza solo al volver a generarlo.`,
      M + 3,
      y + 5,
      { maxWidth: W - 6 },
    )
    y += 11.5
  } else {
    y += 3
  }

  // --- KPIs ---
  const kpiY = y;
  const kpiH = 21
  const kpiW = (W - 9) / 4
  datos.forEach((d, i) => {
    const kx = M + i * (kpiW + 3)
    doc.setFillColor(...(d.esEstimado ? AMBAR_CLARO : GRIS_CLARO))
    doc.roundedRect(kx, kpiY, kpiW, kpiH, 2, 2, 'F')
    doc.setFillColor(...(d.esEstimado ? AMBAR : ROJO))
    doc.rect(kx, kpiY, kpiW, 1.3, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...(d.esEstimado ? AMBAR : ROJO))
    doc.text(d.asistentes !== null ? formatNumero(d.asistentes) : '—', kx + kpiW / 2, kpiY + 11, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...GRIS)
    doc.text(`${d.anio}${d.esEstimado ? ' (estimado)' : d.asistentes === null ? ' (sin evento)' : ''}`, kx + kpiW / 2, kpiY + 17, {
      align: 'center',
    })
  })
  y = kpiY + kpiH + 11

  // --- Gráfico de barras ---
  tituloSeccion(doc, 'Crecimiento de la asistencia, año a año', M, y)
  y += 7
  dibujarBarras(doc, M, y, W, 42, datos)
  y += 42 + 13

  // --- Tabla ---
  tituloSeccion(doc, 'Detalle por año', M, y)
  y += 6
  const cols = [
    { label: 'Año', w: 15 },
    { label: 'Fecha', w: 24 },
    { label: 'Asistentes', w: 26 },
    { label: 'Crecim. vs. último año con dato', w: 45 },
    { label: 'Iglesia ago-oct (todas las áreas)', w: 44 },
    { label: 'Impacto', w: W - 15 - 24 - 26 - 45 - 44 },
  ]
  let cx = M
  doc.setFillColor(...ROJO)
  doc.roundedRect(M, y, W, 9, 1.3, 1.3, 'F')
  doc.rect(M, y + 4.5, W, 4.5, 'F') // cuadra las esquinas inferiores con la fila de abajo
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.8)
  doc.setTextColor(255, 255, 255)
  cols.forEach((c) => {
    doc.text(c.label, cx + 2, y + 5.6, { maxWidth: c.w - 3 })
    cx += c.w
  })
  y += 9
  datos.forEach((d, i) => {
    const rowH = 7.2
    if (i % 2 === 1) {
      doc.setFillColor(...GRIS_CLARO)
      doc.rect(M, y, W, rowH, 'F')
    }
    cx = M
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...TEXTO)
    const crecim = crecimientos.get(d.anio)
    const impacto = impactos.get(d.anio)
    const vals = [
      String(d.anio),
      d.fecha ?? '—',
      d.asistentes !== null ? formatNumero(d.asistentes) + (d.esEstimado ? ' (est.)' : '') : '—',
      crecim !== null && crecim !== undefined ? `${crecim >= 0 ? '+' : ''}${(crecim * 100).toFixed(1)}%` : '—',
      formatNumero(totalesIglesia.get(d.anio) ?? 0),
      impacto !== null && impacto !== undefined ? `${(impacto * 100).toFixed(2)}%` : '—',
    ]
    cols.forEach((c, j) => {
      doc.text(vals[j], cx + 2, y + 4.9, { maxWidth: c.w - 3 })
      cx += c.w
    })
    y += rowH
  })
  y += 11

  // --- Conclusión dinámica ---
  tituloSeccion(doc, 'Lectura del informe', M, y)
  y += 7

  const d2023 = datos.find((d) => d.anio === 2023)!
  const d2024 = datos.find((d) => d.anio === 2024)!
  const dUltimo = datos.find((d) => d.anio === ANIOS[ANIOS.length - 1])!
  const crecimientoEvento = crecimientos.get(dUltimo.anio)
  const impacto2023 = impactos.get(2023)
  const impactoUltimo = impactos.get(dUltimo.anio)

  const frases: string[] = []
  if (d2023.asistentes !== null && d2024.asistentes !== null) {
    const g = pct(d2023.asistentes, d2024.asistentes)!
    frases.push(
      `Fiesta de la Luz nació fuerte: de 2023 a 2024 la asistencia creció ${(g * 100).toFixed(1)}% (de ${formatNumero(d2023.asistentes)} a ${formatNumero(d2024.asistentes)} asistentes).`,
    )
  }
  frases.push('2025 queda como un vacío real en el histórico: no se realizó el evento, o no se registró su asistencia.')
  if (crecimientoEvento !== null && crecimientoEvento !== undefined) {
    frases.push(
      `${dUltimo.esEstimado ? 'Con el valor estimado de hoy, la' : 'La'} asistencia ${dUltimo.esEstimado ? 'estaría creciendo' : 'creció'} ${(crecimientoEvento * 100).toFixed(1)}% respecto al último año con dato (2024).`,
    )
  }
  if (impacto2023 !== null && impactoUltimo !== null && impacto2023 !== undefined && impactoUltimo !== undefined) {
    const sube = impactoUltimo > impacto2023
    frases.push(
      `El "peso" del evento dentro de la actividad de la iglesia en esa misma época del año (agosto-octubre) pasó de ${(impacto2023 * 100).toFixed(2)}% en 2023 a ${(impactoUltimo * 100).toFixed(2)}% ${dUltimo.esEstimado ? '(estimado) ' : ''}en ${dUltimo.anio} — ${sube ? 'Fiesta de la Luz está ganando terreno dentro de la iglesia, creciendo más rápido que el resto de la actividad de esa temporada' : 'Fiesta de la Luz está perdiendo peso relativo frente al resto de la actividad de esa temporada'}.`,
    )
  }
  if (dUltimo.esEstimado) {
    frases.push(
      `Este informe usa ${formatNumero(ASISTENCIA_ESTIMADA_HOY)} asistentes como estimación para ${dUltimo.anio} — vuelve a generar el informe desde "Informe Especial" una vez registrada la asistencia real del día para reemplazar automáticamente esta cifra.`,
    )
  }

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.setTextColor(...TEXTO)
  for (const frase of frases) {
    const lineas = doc.splitTextToSize(`•  ${frase}`, W)
    doc.text(lineas, M, y)
    y += lineas.length * 4.6 + 2
  }

  // --- Pie de página ---
  const footerY = 289
  dibujarDegradado(doc, 0, footerY, 210, 1.2, ROJO, NARANJA)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7)
  doc.setTextColor(...GRIS)
  doc.text(
    'Nota metodológica: el histórico de asistencia de la app comienza el 06-08-2023, por eso el "impacto" se mide en la ventana agosto-octubre (el único tramo con datos completos en los 4 años) y no sobre el año calendario completo.',
    M,
    footerY + 4.5,
    { maxWidth: W - 30 },
  )
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...ROJO)
  doc.text('Asistencia ICTUE', 210 - M, footerY + 4.5, { align: 'right' })

  doc.save(`Informe_Especial_FiestaDeLaLuz_2023-2026.pdf`)
}
