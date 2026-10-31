// Generador del "Informe Especial" — Fiesta de la Luz 2023-2026.
//
// Pensado para regenerarse solo: busca la reunión con observaciones "Fiesta de la Luz"
// de cada año directo en los datos ya cargados (sin llamadas extra a Supabase). Si el año
// en curso todavía no tiene el dato real ingresado, usa una asistencia ASUMIDA (ver
// ASISTENCIA_ESTIMADA_HOY) y lo marca claramente como estimado en todo el informe — apenas
// se ingrese la asistencia real del día, el botón "Informe Especial" vuelve a generar el
// PDF con el número real, sin tocar este código.
import jsPDF from 'jspdf'
import type { ReunionAgregada } from './aggregate'
import { formatNumero } from './format'

/** Asistencia asumida para el año en curso mientras no se haya ingresado el dato real
 * (pedido explícito 2026-10-31: "asume que la asistencia de hoy serán 7500 personas"). */
const ASISTENCIA_ESTIMADA_HOY = 7500
const ANIOS = [2023, 2024, 2025, 2026]

const ROJO: [number, number, number] = [220, 38, 38]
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

function dibujarBarras(doc: jsPDF, x: number, y: number, w: number, h: number, datos: DatoAnual[]) {
  const max = Math.max(...datos.map((d) => d.asistentes ?? 0), 1)
  const n = datos.length
  const gap = 8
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
    const barH = (val / max) * h
    const by = y + h - barH
    if (d.esEstimado) {
      doc.setFillColor(...AMBAR_CLARO)
      doc.setDrawColor(...AMBAR)
      doc.setLineWidth(0.6)
      doc.rect(bx, by, barW, barH, 'FD')
    } else if (d.asistentes !== null) {
      doc.setFillColor(...ROJO)
      doc.rect(bx, by, barW, barH, 'F')
    }
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...(d.esEstimado ? AMBAR : TEXTO))
    if (d.asistentes !== null) {
      doc.text(formatNumero(val) + (d.esEstimado ? ' (est.)' : ''), bx + barW / 2, by - 2, { align: 'center' })
    } else {
      doc.setFont('helvetica', 'italic')
      doc.setTextColor(...GRIS)
      doc.text('sin evento', bx + barW / 2, y + h - 2, { align: 'center' })
    }
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...TEXTO)
    doc.text(String(d.anio), bx + barW / 2, y + h + 6, { align: 'center' })
  })
}

/** Genera el PDF de una página y lo descarga en el navegador. */
export function generarInformeFiestaLuz(reuniones: ReunionAgregada[]): void {
  const { datos, totalesIglesia, crecimientos, impactos } = construirDatos(reuniones)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const M = 16
  const W = 210 - M * 2
  let y = M

  // --- Encabezado ---
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...ROJO)
  doc.text('Informe Especial — Fiesta de la Luz (2023–2026)', M, y)
  y += 6
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9)
  doc.setTextColor(...GRIS)
  const hoy = new Date()
  const fechaGen = hoy.toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })
  doc.text(
    `Generado el ${fechaGen} · impacto medido como % de la asistencia total de la iglesia (todas las áreas) en la ventana agosto-octubre de cada año.`,
    M,
    y,
    { maxWidth: W },
  )
  y += 7

  const tieneEstimado = datos.some((d) => d.esEstimado)
  if (tieneEstimado) {
    doc.setFillColor(...AMBAR_CLARO)
    doc.rect(M, y, W, 7, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...AMBAR)
    doc.text(
      `⚠ La asistencia de ${datos.find((d) => d.esEstimado)?.anio} es un valor ESTIMADO (${formatNumero(ASISTENCIA_ESTIMADA_HOY)}) mientras se ingresa el dato real del día — este informe se actualiza solo al volver a generarlo.`,
      M + 2,
      y + 4.8,
      { maxWidth: W - 4 },
    )
    y += 11
  } else {
    y += 4
  }

  // --- KPIs ---
  const kpiY = y
  const kpiH = 20
  const kpiW = (W - 9) / 4
  datos.forEach((d, i) => {
    const kx = M + i * (kpiW + 3)
    doc.setFillColor(...(d.esEstimado ? AMBAR_CLARO : GRIS_CLARO))
    doc.rect(kx, kpiY, kpiW, kpiH, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...(d.esEstimado ? AMBAR : ROJO))
    doc.text(d.asistentes !== null ? formatNumero(d.asistentes) : '—', kx + kpiW / 2, kpiY + 9, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...GRIS)
    doc.text(`${d.anio}${d.esEstimado ? ' (estimado)' : d.asistentes === null ? ' (sin evento)' : ''}`, kx + kpiW / 2, kpiY + 15.5, {
      align: 'center',
    })
  })
  y = kpiY + kpiH + 10

  // --- Gráfico de barras ---
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...TEXTO)
  doc.text('Crecimiento de la asistencia, año a año', M, y)
  y += 6
  dibujarBarras(doc, M, y, W, 42, datos)
  y += 42 + 12

  // --- Tabla ---
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Detalle por año', M, y)
  y += 5
  const cols = [
    { label: 'Año', w: 16 },
    { label: 'Fecha', w: 26 },
    { label: 'Asistentes', w: 28 },
    { label: 'Crecim. vs. último año con dato', w: 46 },
    { label: 'Iglesia ago-oct (todas las áreas)', w: 48 },
    { label: '% Impacto', w: W - 16 - 26 - 28 - 46 - 48 },
  ]
  let cx = M
  doc.setFillColor(...ROJO)
  doc.rect(M, y, W, 7, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(255, 255, 255)
  cols.forEach((c) => {
    doc.text(c.label, cx + 2, y + 4.8, { maxWidth: c.w - 3 })
    cx += c.w
  })
  y += 7
  datos.forEach((d, i) => {
    const rowH = 7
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
      doc.text(vals[j], cx + 2, y + 4.8, { maxWidth: c.w - 3 })
      cx += c.w
    })
    y += rowH
  })
  y += 10

  // --- Conclusión dinámica ---
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...TEXTO)
  doc.text('Lectura del informe', M, y)
  y += 6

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
      `Fiesta de la Luz nació fuerte: de 2023 a 2024 la asistencia creció ${(g * 100).toFixed(1)}% (${formatNumero(d2023.asistentes)} → ${formatNumero(d2024.asistentes)}).`,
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

  y += 2
  doc.setDrawColor(...GRIS_CLARO)
  doc.line(M, y, M + W, y)
  y += 5
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7.5)
  doc.setTextColor(...GRIS)
  doc.text(
    'Nota metodológica: el histórico de asistencia de la app comienza el 06-08-2023, por eso el "impacto" se mide en la ventana agosto-octubre (el único tramo con datos completos en los 4 años) y no sobre el año calendario completo.',
    M,
    y,
    { maxWidth: W },
  )

  doc.save(`Informe_Especial_FiestaDeLaLuz_2023-2026.pdf`)
}
