import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData } from '../context/DataContext'
import { Cargando, ErrorCarga } from '../components/EstadoCarga'
import DeltaBadge from '../components/DeltaBadge'
import {
  agruparReuniones,
  comparativoMesTodosLosAnios,
  idAreaPrincipal,
  instantesConDato,
  rankingExpositores,
  resumenDeInstante,
  serieMensualTodosLosAnios,
  totalesPorAnioHastaFecha,
} from '../lib/aggregate'
import { formatFechaCorta, formatFechaLarga, formatHora, formatNumero, capitalizar, NOMBRES_DIA_SEMANA, NOMBRES_MES } from '../lib/format'
import { generarAnalisisInstante } from '../lib/insights'
import { conTitulo } from '../lib/genero'

const COLOR_ACTUAL = '#dc2626' // red-600
const COLORES_ANTERIORES = ['#78716c', '#a8a29e', '#d6d3d1'] // stone-500/400/300, del más al menos reciente

export default function Dashboard({ enlaceExplorar = true }: { enlaceExplorar?: boolean }) {
  const { filas, loading, error } = useData()

  const reuniones = useMemo(() => agruparReuniones(filas), [filas])
  const areaPrincipalId = useMemo(() => idAreaPrincipal(reuniones), [reuniones])
  const instantes = useMemo(() => instantesConDato(reuniones), [reuniones])
  const diaSemanaPorFecha = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const r of reuniones) if (!mapa.has(r.fecha)) mapa.set(r.fecha, r.diaSemanaNum)
    return mapa
  }, [reuniones])

  const [seleccion, setSeleccion] = useState<string | null>(null)

  if (loading) return <Cargando />
  if (error) return <ErrorCarga mensaje={error} />
  if (reuniones.length === 0 || !areaPrincipalId || instantes.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center text-stone-500">
        Aún no hay reuniones registradas.{' '}
        <Link to="/ingresar" className="font-semibold text-red-600 hover:underline">
          Ingresa la primera aquí
        </Link>
        .
      </div>
    )
  }

  const claveActiva = seleccion && instantes.some((i) => `${i.fecha}|${i.hora}` === seleccion)
    ? seleccion
    : `${instantes[instantes.length - 1].fecha}|${instantes[instantes.length - 1].hora}`
  const [fechaActiva, horaActiva] = claveActiva.split('|')

  const resumen = resumenDeInstante(reuniones, fechaActiva, horaActiva)!
  const analisis = generarAnalisisInstante(resumen, reuniones, areaPrincipalId)

  const serieAnual = serieMensualTodosLosAnios(reuniones, null)
  const aniosSerie = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b).map(String)
  const anioMasReciente = aniosSerie[aniosSerie.length - 1]

  const topExpositores = rankingExpositores(reuniones, areaPrincipalId, {
    hastaFecha: fechaActiva,
    ventanaDias: 365,
    reunionesMinimas: 5,
  })

  const historicoAnio = totalesPorAnioHastaFecha(reuniones, null, resumen.fecha)
  const historicoMes = comparativoMesTodosLosAnios(reuniones, null, resumen.comparativoMensual.mes)

  return (
    <div className="space-y-6">
      {/* Hero: resumen del horario seleccionado */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-red-600 via-red-600 to-orange-600 text-white shadow-lg shadow-red-900/10">
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium uppercase tracking-wide text-red-100">Resumen de la REUNION</p>
              <h1 className="mt-1 text-lg font-semibold sm:text-xl">
                {capitalizar(formatFechaLarga(resumen.fecha))} · {formatHora(resumen.hora)} h
              </h1>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-red-100">
                Ver otra REUNION
              </label>
              <select
                value={claveActiva}
                onChange={(e) => setSeleccion(e.target.value)}
                className="rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-sm font-medium text-white outline-none backdrop-blur [color-scheme:dark]"
              >
                {[...instantes].reverse().map((i) => (
                  <option key={`${i.fecha}|${i.hora}`} value={`${i.fecha}|${i.hora}`} className="text-stone-800">
                    {NOMBRES_DIA_SEMANA[(diaSemanaPorFecha.get(i.fecha) ?? 1) - 1]?.slice(0, 3)}{' '}
                    {formatFechaCorta(i.fecha)} {formatHora(i.hora)} h
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-4">
            <div>
              <p className="text-5xl font-bold tabular-nums sm:text-6xl">{formatNumero(resumen.total)}</p>
              <p className="text-sm text-red-100">asistentes en total (todas las áreas de este horario)</p>
            </div>
            <div className="flex flex-wrap gap-2 pb-2">
              <DeltaBadge valor={resumen.variacionSemanaPasada} etiqueta="vs. semana pasada" />
              <DeltaBadge valor={resumen.comparativoMensual.variacion} etiqueta={`vs. mes ${resumen.comparativoMensual.anioAnterior}`} />
            </div>
          </div>
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-red-100/80">
            👆 Las dos comparaciones de arriba: <strong className="font-semibold">vs. semana pasada</strong> compara
            este mismo horario (mismo día y hora) contra el de exactamente 7 días atrás.{' '}
            <strong className="font-semibold">vs. mes {resumen.comparativoMensual.anioAnterior}</strong> compara lo
            acumulado de este mes (todas las áreas, desde el día 1 hasta hoy) contra lo que llevaba el mismo mes de{' '}
            {resumen.comparativoMensual.anioAnterior}, usando la misma cantidad de reuniones en ambos años para que
            la comparación sea justa aunque el mes esté a medio terminar.
          </p>

          {resumen.totalDelDia !== resumen.total && (
            <p className="mt-2 text-xs text-red-100">
              Total del día completo (todas las reuniones): <span className="font-semibold">{formatNumero(resumen.totalDelDia)}</span>
            </p>
          )}

          {/* Acumulados del año y del mes, en curso, cada uno con su histórico por año al lado */}
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl bg-white/15 p-4 backdrop-blur">
              <p className="text-xs font-medium uppercase tracking-wide text-red-100">📅 Acumulado {resumen.comparativoAnual.anioActual}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <p className="text-2xl font-bold tabular-nums">{formatNumero(resumen.comparativoAnual.totalActual)}</p>
                {resumen.comparativoAnual.totalAnterior !== null && (
                  <p className="text-xs text-red-100/80 tabular-nums">
                    {resumen.comparativoAnual.anioAnterior}: {formatNumero(resumen.comparativoAnual.totalAnterior)}
                  </p>
                )}
              </div>
              <DeltaBadge valor={resumen.comparativoAnual.variacion} etiqueta={`vs. ${resumen.comparativoAnual.anioAnterior} a la fecha`} />
            </div>
            <HistoricoAnios
              titulo="📊 Histórico por año"
              filas={historicoAnio.map((h) => ({ anio: h.anio, total: h.total }))}
              anioActual={resumen.comparativoAnual.anioActual}
            />
            <div className="rounded-xl bg-white/15 p-4 backdrop-blur">
              <p className="text-xs font-medium uppercase tracking-wide text-red-100">🗓️ Acumulado del mes</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <p className="text-2xl font-bold tabular-nums">{formatNumero(resumen.comparativoMensual.totalActual)}</p>
                {resumen.comparativoMensual.totalAnterior !== null && (
                  <p className="text-xs text-red-100/80 tabular-nums">
                    {resumen.comparativoMensual.anioAnterior}: {formatNumero(resumen.comparativoMensual.totalAnterior)}
                  </p>
                )}
              </div>
              <DeltaBadge valor={resumen.comparativoMensual.variacion} etiqueta={`vs. mes ${resumen.comparativoMensual.anioAnterior}`} />
            </div>
            <HistoricoAnios
              titulo={`📊 Histórico de ${NOMBRES_MES[resumen.comparativoMensual.mes - 1]}`}
              filas={historicoMes.map((h) => ({ anio: h.anio, total: h.total }))}
              anioActual={resumen.comparativoMensual.anioActual}
            />
          </div>

          {resumen.recordSlot?.esNuevoRecord && (
            <div className="mt-5 flex items-center gap-3 rounded-xl border border-amber-300/50 bg-amber-400/25 p-4 backdrop-blur">
              <span className="text-3xl">🏆</span>
              <div>
                <p className="text-sm font-bold text-amber-50">¡Nuevo récord histórico para este horario!</p>
                <p className="text-xs leading-relaxed text-amber-100/90">
                  Nunca antes habían asistido tantas personas a esta REUNION en este horario. Superó el récord
                  anterior de {formatNumero(resumen.recordSlot.maximoHistorico)} del{' '}
                  {formatFechaCorta(resumen.recordSlot.fechaRecord)}.
                </p>
              </div>
            </div>
          )}
        </div>

        {resumen.porArea.length > 1 && (
          <div className="grid grid-cols-2 gap-px bg-red-400/30 sm:grid-cols-4">
            {resumen.porArea.map((a) => (
              <div key={a.areaId} className="bg-red-700/40 px-4 py-3">
                <p className="text-xs text-red-100">{a.areaNombre}</p>
                <p className="text-xl font-bold tabular-nums">{formatNumero(a.cantidad)}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Análisis breve */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold text-stone-800">📌 Análisis del día</h2>
          <ul className="space-y-2">
            {analisis.map((frase, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-stone-600">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
                {frase}
              </li>
            ))}
          </ul>

          <h3 className="mb-2 mt-6 text-sm font-semibold text-stone-700">Tendencia del año (todas las áreas)</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={serieAnual} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="nombreMes" tick={{ fontSize: 11 }} stroke="#a8a29e" />
                <YAxis tick={{ fontSize: 11 }} stroke="#a8a29e" />
                <Tooltip formatter={(v) => formatNumero(Number(v))} labelStyle={{ color: '#44403c' }} />
                <Legend />
                {aniosSerie.map((anio, i) => {
                  const esActual = anio === anioMasReciente
                  const posDesdeElFinal = aniosSerie.length - 1 - i
                  return (
                    <Line
                      key={anio}
                      type="monotone"
                      dataKey={anio}
                      name={anio}
                      stroke={esActual ? COLOR_ACTUAL : COLORES_ANTERIORES[(posDesdeElFinal - 1) % COLORES_ANTERIORES.length]}
                      strokeWidth={esActual ? 2.5 : 1.75}
                      strokeDasharray={esActual ? undefined : '5 4'}
                      dot={esActual ? { r: 3 } : false}
                    />
                  )
                })}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs text-stone-400">
            El mes en curso se compara con la misma cantidad de reuniones ya ocurridas este mes, en cada año.
          </p>
          {enlaceExplorar && (
            <Link to="/explorar" className="mt-3 inline-block text-sm font-semibold text-red-600 hover:underline">
              Ver más estadísticas y comparativos →
            </Link>
          )}
        </section>

        {/* Ranking expositores */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-base font-semibold text-stone-800">🎤 Promedio por expositor</h2>
          <p className="mb-3 text-xs text-stone-400">
            Último año hasta el {formatFechaCorta(resumen.fecha)} · 5 o más reuniones
          </p>

          {resumen.comparativoSlot && (
            <div className="mb-4 rounded-lg bg-stone-50 p-3">
              <p className="text-xs text-stone-500">
                Este horario ({NOMBRES_DIA_SEMANA[resumen.diaSemanaNum - 1]} {formatHora(resumen.hora)} h) vs. su
                promedio del último año ({formatNumero(resumen.comparativoSlot.promedio)}, en{' '}
                {resumen.comparativoSlot.reunionesUsadas} reuniones):
              </p>
              <div className="mt-1.5">
                <DeltaBadge valor={resumen.comparativoSlot.variacion} etiqueta="vs. promedio del horario" />
              </div>
            </div>
          )}

          {resumen.recordSlot && !resumen.recordSlot.esNuevoRecord && (
            <p className="mb-4 text-xs text-stone-400">
              🏆 Récord histórico de este horario: {formatNumero(resumen.recordSlot.maximoHistorico)}, el{' '}
              {formatFechaCorta(resumen.recordSlot.fechaRecord)}.
            </p>
          )}

          {topExpositores.length === 0 ? (
            <p className="text-sm text-stone-400">Aún no hay suficientes datos en este período.</p>
          ) : (
            <ul className="space-y-3">
              {topExpositores.slice(0, 6).map((e, i) => (
                <li key={e.expositor} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-50 text-xs font-semibold text-red-600">
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-stone-700">{conTitulo(e.expositor)}</p>
                      <p className="text-xs text-stone-400">
                        {e.reuniones} reuniones · {formatNumero(e.total)} en total
                      </p>
                    </div>
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-stone-700">{formatNumero(e.promedio)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

/** Cuadro compacto con el total de cada año disponible (mismo criterio de corte que la
 * tarjeta grande de al lado), para que el lector vea de un vistazo todo el histórico, no
 * solo el año inmediatamente anterior. */
function HistoricoAnios({
  titulo,
  filas,
  anioActual,
}: {
  titulo: string
  filas: { anio: number; total: number }[]
  anioActual: number
}) {
  const ordenadas = [...filas].sort((a, b) => b.anio - a.anio)
  return (
    <div className="rounded-xl bg-white/10 p-4 backdrop-blur">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-red-100">{titulo}</p>
      {ordenadas.length === 0 ? (
        <p className="text-xs text-red-100/70">Sin histórico todavía.</p>
      ) : (
        <ul className="space-y-1">
          {ordenadas.map((f) => {
            const esActual = f.anio === anioActual
            return (
              <li key={f.anio} className="flex items-center justify-between gap-2 text-sm">
                <span className={esActual ? 'font-semibold text-white' : 'text-red-100/80'}>
                  {f.anio}
                  {esActual ? ' (en curso)' : ''}
                </span>
                <span className={`tabular-nums ${esActual ? 'font-bold text-white' : 'text-red-100/80'}`}>
                  {formatNumero(f.total)}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
