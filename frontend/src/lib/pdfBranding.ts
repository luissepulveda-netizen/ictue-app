// Helpers de diseño compartidos por todos los informes PDF de ICTUE (jsPDF), para que
// cualquier informe nuevo mantenga la misma identidad visual sin repetir código: el
// degradado rojo→naranja del hero de la app, el logo circular, los encabezados de
// sección con barra de acento, y la paleta de colores. Ver LOOK_AND_FEEL.md.
//
// GOTCHA importante (encontrado y corregido 2026-10-31): las fuentes estándar de jsPDF
// (helvetica/times/courier) usan WinAnsiEncoding (Latin-1 + algunos extras), NO Unicode
// completo. Símbolos como ⚠ → ✓ ▲ ▼ 📄 NO existen ahí y rompen el espaciado de todo el
// texto que los contiene (se ve con las letras separadas, sin lanzar ningún error). Los
// únicos "especiales" seguros son los que ya se usan acá: • (bullet), – (en-dash) y
// — (em-dash). Para cualquier texto nuevo dentro de un PDF: usar palabras en vez de
// símbolos/emoji ("sube"/"baja" en vez de ▲/▼, "AVISO:" en vez de ⚠).
import type jsPDF from 'jspdf'

export const ROJO: [number, number, number] = [220, 38, 38] // red-600
export const NARANJA: [number, number, number] = [234, 88, 12] // orange-600
export const ROJO_CLARO: [number, number, number] = [254, 226, 226] // red-100
export const VERDE: [number, number, number] = [21, 128, 61] // emerald-700, para "fortalezas"/positivo
export const VERDE_CLARO: [number, number, number] = [220, 252, 231]
export const AZUL: [number, number, number] = [29, 78, 216] // blue-700, para "oportunidades"
export const AZUL_CLARO: [number, number, number] = [219, 234, 254]
export const AMBAR: [number, number, number] = [180, 83, 9]
export const AMBAR_CLARO: [number, number, number] = [254, 243, 199]
export const ROSA: [number, number, number] = [190, 18, 60] // rose-700, para "amenazas"/negativo
export const ROSA_CLARO: [number, number, number] = [255, 228, 230]
export const GRIS: [number, number, number] = [120, 113, 108]
export const GRIS_CLARO: [number, number, number] = [245, 245, 244]
export const TEXTO: [number, number, number] = [31, 41, 55]

/** Carga una imagen del /public como `HTMLImageElement`, lista para `doc.addImage()`. */
export function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null) // sin logo no se rompe el informe, solo se omite
    img.src = src
  })
}

/** Rectángulo relleno con un degradado horizontal lineal entre dos colores (jsPDF no
 * soporta degradados nativos: se simula con muchas franjas verticales angostas). */
export function dibujarDegradado(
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
export function dibujarLogoCircular(doc: jsPDF, img: HTMLImageElement, cx: number, cy: number, r: number) {
  doc.saveGraphicsState()
  doc.setFillColor(255, 255, 255)
  doc.circle(cx, cy, r, 'F')
  doc.circle(cx, cy, r, null)
  doc.clip()
  doc.discardPath()
  doc.addImage(img, 'JPEG', cx - r, cy - r, r * 2, r * 2)
  doc.restoreGraphicsState()
}

/** Encabezado de marca: franja degradada + logo + wordmark + etiqueta a la derecha.
 * Devuelve la altura usada (mm), para saber dónde seguir dibujando. */
export function dibujarEncabezadoMarca(
  doc: jsPDF,
  logo: HTMLImageElement | null,
  margen: number,
  etiquetaDerecha: string,
  fechaTexto: string,
): number {
  const HEADER_H = 26
  dibujarDegradado(doc, 0, 0, 210, HEADER_H, ROJO, NARANJA)
  if (logo) dibujarLogoCircular(doc, logo, margen + 8, HEADER_H / 2, 8)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(255, 255, 255)
  doc.text('ICTUE', margen + (logo ? 20 : 0), HEADER_H / 2 - 1.5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...ROJO_CLARO)
  doc.text('Iglesia Cristo Tu Única Esperanza', margen + (logo ? 20 : 0), HEADER_H / 2 + 3.5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(255, 255, 255)
  doc.text(etiquetaDerecha, 210 - margen, 10, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...ROJO_CLARO)
  doc.text(fechaTexto, 210 - margen, 15, { align: 'right' })

  return HEADER_H
}

/** Encabezado de sección: barra roja de acento + título. */
export function tituloSeccion(doc: jsPDF, texto: string, x: number, y: number, color: [number, number, number] = ROJO) {
  doc.setFillColor(...color)
  doc.rect(x, y - 4.2, 1.3, 5.6, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11.5)
  doc.setTextColor(...TEXTO)
  doc.text(texto, x + 4, y)
}

/** Pie de página: línea degradada + nota metodológica (izquierda) + marca (derecha). */
export function dibujarPie(doc: jsPDF, margen: number, w: number, nota: string, footerY = 289) {
  dibujarDegradado(doc, 0, footerY, 210, 1.2, ROJO, NARANJA)
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7)
  doc.setTextColor(...GRIS)
  doc.text(nota, margen, footerY + 4.5, { maxWidth: w - 30 })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...ROJO)
  doc.text('Asistencia ICTUE', 210 - margen, footerY + 4.5, { align: 'right' })
}

/** Nueva página en blanco con el mismo margen/retorno de posición Y inicial. */
export function nuevaPagina(doc: jsPDF): void {
  doc.addPage()
}
