import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { Cargando, ErrorCarga } from '../components/EstadoCarga'
import {
  acumuladoTodosLosAnios,
  agruparReuniones,
  comparativoMesTodosLosAnios,
  idAreaPrincipal,
  rankingExpositores,
  seriesPorSlotTodosLosAnios,
  serieSemanalTodosLosAnios,
  totalesPorAnioHastaFecha,
} from '../lib/aggregate'
import { formatFechaCorta, formatNumero } from '../lib/format'
import { conTitulo } from '../lib/genero'
import { generarInformeFiestaLuz } from '../lib/informeFiestaLuz'
import { generarInformeAnual } from '../lib/informeAnual'
import { registrar } from '../lib/auditoria'

type Vista = 'semanal' | 'pordia' | 'mensual' | 'acumulado' | 'anual' | 'expositores'

const VISTAS: { id: Vista; label: string }[] = [
  { id: 'semanal', label: 'Tendencia semanal' },
  { id: 'pordia', label: 'Por día de REUNION' },
  { id: 'mensual', label: 'Comparativo mensual' },
  { id: 'acumulado', label: 'Acumulado del año' },
  { id: 'anual', label: 'Comparativo por año' },
  { id: 'expositores', label: 'Por expositor' },
]

const NOMBRES_MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const COLOR_ACTUAL = '#dc2626'
const COLORES_ANTERIORES = ['#78716c', '#a8a29e', '#d6d3d1']

/** Valor especial del selector de área para "todas las áreas sumadas" (no es un id real). */
const TODAS = '__todas__'

/** Tick de eje X para gráficos semanales: la etiqueta de la semana, y debajo el mes al
 * que corresponde (para que el lector no tenga que contar semanas para ubicarse). */
function TickSemana({
  x = 0,
  y = 0,
  payload,
  mesesPorEtiqueta,
  chico = false,
}: {
  x?: number
  y?: number
  payload?: { value: string }
  mesesPorEtiqueta: Map<string, string>
  chico?: boolean
}) {
  const mes = payload ? mesesPorEtiqueta.get(payload.value) : undefined
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} dy={chico ? 10 : 11} textAnchor="middle" fontSize={chico ? 10 : 11} fill="#94a3b8">
        {payload?.value}
      </text>
      {mes && (
        <text x={0} y={0} dy={chico ? 21 : 23} textAnchor="middle" fontSize={chico ? 8 : 9} fill="#cbd5e1">
          {mes}
        </text>
      )}
    </g>
  )
}

/** Promedio de una columna (año) de filas semanales, ignorando semanas sin dato. */
function promedioColumna(filas: Record<string, unknown>[], anio: string): number | null {
  const valores = filas.map((f) => f[anio]).filter((v): v is number => typeof v === 'number')
  if (valores.length === 0) return null
  return valores.reduce((a, b) => a + b, 0) / valores.length
}

export default function Explorar() {
  const { filas, areas, loading, error } = useData()
  const { perfil } = useAuth()
  const reuniones = useMemo(() => agruparReuniones(filas), [filas])
  const areaPrincipalId = useMemo(() => idAreaPrincipal(reuniones), [reuniones])
  const areasActivas = useMemo(() => areas.filter((a) => a.activo), [areas])
  const nombreAreaPrincipal = areas.find((a) => a.id === areaPrincipalId)?.nombre ?? 'principal'

  const [areaId, setAreaId] = useState<string>(TODAS)
  const [vista, setVista] = useState<Vista>('semanal')
  const [mes, setMes] = useState<number>(new Date().getMonth() + 1)

  // Auditoría: cada análisis consultado (vista y área), al dejar de cambiarlos
  useEffect(() => {
    const t = setTimeout(() => {
      const nombreVista = VISTAS.find((v) => v.id === vista)?.label ?? vista
      const nombreArea = areaId === TODAS ? 'todas las áreas' : (areas.find((a) => a.id === areaId)?.nombre ?? 'un área')
      registrar('consulta.explorar_vista', `Consultó «${nombreVista}» · ${nombreArea}`)
    }, 1200)
    return () => clearTimeout(t)
  }, [vista, areaId, areas])
  const [textoObservacion, setTextoObservacion] = useState('')

  const areaSeleccionada = areaId
  const areaParaFunciones = areaSeleccionada === TODAS ? null : areaSeleccionada

  const reunionesFiltradas = useMemo(() => {
    const texto = textoObservacion.trim().toLowerCase()
    if (!texto) return reuniones
    return reuniones.filter((r) => r.observaciones?.toLowerCase().includes(texto))
  }, [reuniones, textoObservacion])

  if (loading) return <Cargando />
  if (error) return <ErrorCarga mensaje={error} />
  if (!areaPrincipalId) {
    return <p className="text-stone-500">Aún no hay datos suficientes para explorar.</p>
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Área de servicio</label>
            <select
              value={areaSeleccionada}
              onChange={(e) => setAreaId(e.target.value)}
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            >
              <option value={TODAS}>Todas</option>
              {areasActivas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Filtrar por observación de la reunión</label>
            <input
              type="text"
              value={textoObservacion}
              onChange={(e) => setTextoObservacion(e.target.value)}
              placeholder="Ej: Conferencia, bautismos…"
              className="w-56 rounded-lg border border-stone-300 px-3 py-1.5 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>
          {vista === 'mensual' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-500">Mes</label>
              <select
                value={mes}
                onChange={(e) => setMes(Number(e.target.value))}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
              >
                {NOMBRES_MES.map((nombre, i) => (
                  <option key={nombre} value={i + 1}>
                    {nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
          {perfil?.permisos.informes && (
            <div className="ml-auto flex gap-2 self-end">
              <button
                onClick={() => {
                  registrar('exportar.informe_anual', 'Generó el Informe Anual Pastoral (PDF)')
                  generarInformeAnual(reuniones)
                }}
                className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
                title="Genera un PDF de 5 páginas con el balance del año, el análisis FODA y recomendaciones pastorales — superusuario, administrador y visualizador"
              >
                📄 Informe Anual Pastoral
              </button>
              <button
                onClick={() => {
                  registrar('exportar.informe_especial', 'Generó el Informe Especial Fiesta de la Luz (PDF)')
                  generarInformeFiestaLuz(reuniones)
                }}
                className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700"
                title="Genera un PDF de una página con el impacto y crecimiento de Fiesta de la Luz (2023-2026) — superusuario, administrador y visualizador"
              >
                📄 Informe Especial
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              onClick={() => setVista(v.id)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                vista === v.id ? 'bg-red-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        {textoObservacion.trim() && (
          <p className="mt-3 text-xs text-stone-400">
            {reunionesFiltradas.length} de {reuniones.length} reuniones coinciden con "{textoObservacion.trim()}" en sus
            observaciones.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        {reunionesFiltradas.length === 0 ? (
          <p className="text-sm text-stone-400">Ninguna reunión coincide con ese filtro de observación.</p>
        ) : (
          <>
            {vista === 'semanal' && <VistaSemanal reuniones={reunionesFiltradas} areaId={areaParaFunciones} />}
            {vista === 'pordia' && <VistaPorDia reuniones={reunionesFiltradas} areaId={areaParaFunciones} />}
            {vista === 'mensual' && <VistaMensual reuniones={reunionesFiltradas} areaId={areaParaFunciones} mes={mes} />}
            {vista === 'acumulado' && <VistaAcumulado reuniones={reunionesFiltradas} areaId={areaParaFunciones} />}
            {vista === 'anual' && <VistaAnual reuniones={reunionesFiltradas} areaId={areaParaFunciones} />}
            {vista === 'expositores' && (
              <VistaExpositores
                reuniones={reunionesFiltradas}
                areaPrincipalId={areaPrincipalId}
                nombreAreaPrincipal={nombreAreaPrincipal}
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}

function VistaSemanal({ reuniones, areaId }: { reuniones: ReturnType<typeof agruparReuniones>; areaId: string | null }) {
  const data = serieSemanalTodosLosAnios(reuniones, areaId)
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b).map(String)
  const anioMasReciente = anios[anios.length - 1]
  const mesesPorEtiqueta = useMemo(() => new Map(data.map((d) => [d.etiqueta, d.mes])), [data])
  const promedioAnioActual = promedioColumna(data, anioMasReciente)
  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-stone-800">Tendencia semanal — todos los años</h2>
      <p className="mb-4 text-xs text-stone-400">Suma de asistentes por semana del calendario (semana 1 a 52), una curva por año, para comparar el mismo período.</p>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis
              dataKey="etiqueta"
              tick={<TickSemana mesesPorEtiqueta={mesesPorEtiqueta} />}
              height={40}
              stroke="#94a3b8"
              interval={3}
            />
            <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <Tooltip formatter={(v) => formatNumero(Number(v))} />
            <Legend />
            {anios.map((anio, i) => {
              const esActual = anio === anioMasReciente
              const posDesdeElFinal = anios.length - 1 - i
              return (
                <Line
                  key={anio}
                  type="monotone"
                  dataKey={anio}
                  name={anio}
                  stroke={esActual ? COLOR_ACTUAL : COLORES_ANTERIORES[(posDesdeElFinal - 1) % COLORES_ANTERIORES.length]}
                  strokeWidth={esActual ? 2.5 : 1.75}
                  strokeDasharray={esActual ? undefined : '5 4'}
                  dot={esActual ? { r: 2.5 } : false}
                  connectNulls
                />
              )
            })}
            {promedioAnioActual !== null && (
              <ReferenceLine
                y={promedioAnioActual}
                stroke={COLOR_ACTUAL}
                strokeWidth={1.5}
                strokeDasharray="6 3"
                ifOverflow="extendDomain"
                label={{
                  value: `Prom. ${anioMasReciente}: ${formatNumero(Math.round(promedioAnioActual))}`,
                  position: 'insideBottomRight',
                  fontSize: 11,
                  fill: COLOR_ACTUAL,
                }}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function VistaMensual({
  reuniones,
  areaId,
  mes,
}: {
  reuniones: ReturnType<typeof agruparReuniones>
  areaId: string | null
  mes: number
}) {
  const data = comparativoMesTodosLosAnios(reuniones, areaId, mes)
  const truncado = data.some((d) => d.truncado)
  const reunionesUsadas = data.find((d) => d.truncado)?.reunionesUsadas ?? 0
  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-stone-800">
        Comparativo de {NOMBRES_MES[mes - 1]} — todos los años
      </h2>
      <p className="mb-4 text-xs text-stone-400">
        {truncado
          ? `Este mes está en curso: se comparan las primeras ${reunionesUsadas} reuniones de cada año, para una comparación justa.`
          : 'Mes completo — se compara el total de cada año.'}
      </p>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="anio" tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <Tooltip formatter={(v) => formatNumero(Number(v))} />
            <Bar dataKey="total" name={NOMBRES_MES[mes - 1]} fill={COLOR_ACTUAL} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function VistaAcumulado({ reuniones, areaId }: { reuniones: ReturnType<typeof agruparReuniones>; areaId: string | null }) {
  const data = acumuladoTodosLosAnios(reuniones, areaId)
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b).map(String)
  const anioMasReciente = anios[anios.length - 1]
  return (
    <div>
      <h2 className="mb-4 text-base font-semibold text-stone-800">Acumulado del año — todos los años, hasta el mes en curso</h2>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="nombreMes" tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <Tooltip formatter={(v) => formatNumero(Number(v))} />
            <Legend />
            {anios.map((anio, i) => {
              const esActual = anio === anioMasReciente
              const posDesdeElFinal = anios.length - 1 - i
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
    </div>
  )
}

function VistaAnual({ reuniones, areaId }: { reuniones: ReturnType<typeof agruparReuniones>; areaId: string | null }) {
  const data = totalesPorAnioHastaFecha(reuniones, areaId)
  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-stone-800">Total de asistencia por año</h2>
      <p className="mb-4 text-xs text-stone-400">
        Cada año pasado se corta en la misma fecha (día y mes) de hoy, para comparar en igualdad de condiciones con el año en curso.
      </p>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
            <XAxis dataKey="anio" tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
            <Tooltip formatter={(v) => formatNumero(Number(v))} />
            <Bar dataKey="total" name="Total a la fecha" fill={COLOR_ACTUAL} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {data.map((d) => (
          <div key={d.anio} className="rounded-lg bg-stone-50 p-3 text-center">
            <p className="text-xs text-stone-400">{d.anio}</p>
            <p className="text-lg font-bold text-stone-700">{formatNumero(d.total)}</p>
            <p className="text-xs text-stone-400">prom. {formatNumero(d.promedio)}/reunión</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function VistaExpositores({
  reuniones,
  areaPrincipalId,
  nombreAreaPrincipal,
}: {
  reuniones: ReturnType<typeof agruparReuniones>
  areaPrincipalId: string
  nombreAreaPrincipal: string
}) {
  const hastaFecha = reuniones.length > 0 ? reuniones[reuniones.length - 1].fecha : undefined
  const data = rankingExpositores(reuniones, areaPrincipalId, { hastaFecha, ventanaDias: 730 })
  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-stone-800">Asistencia promedio por expositor</h2>
      <p className="mb-4 text-xs text-stone-400">
        Últimos 2 años · solo considera el área principal ({nombreAreaPrincipal}). Útil para planificar próximas fechas.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-xs uppercase text-stone-400">
              <th className="py-2 pr-2">Expositor</th>
              <th className="px-2 py-2 text-right">Reuniones</th>
              <th className="px-2 py-2 text-right">Promedio</th>
              <th className="px-2 py-2 text-right">Total</th>
              <th className="py-2 pl-2 text-right">Última vez</th>
            </tr>
          </thead>
          <tbody>
            {data.map((e) => (
              <tr key={e.expositor} className="border-b border-stone-100 hover:bg-stone-50">
                <td className="py-2 pr-2 font-medium text-stone-700">{conTitulo(e.expositor)}</td>
                <td className="px-2 py-2 text-right text-stone-500">{e.reuniones}</td>
                <td className="px-2 py-2 text-right font-semibold text-stone-700">{formatNumero(e.promedio)}</td>
                <td className="px-2 py-2 text-right text-stone-500">{formatNumero(e.total)}</td>
                <td className="py-2 pl-2 text-right text-stone-400">{formatFechaCorta(e.ultimaFecha)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function VistaPorDia({ reuniones, areaId }: { reuniones: ReturnType<typeof agruparReuniones>; areaId: string | null }) {
  const slots = seriesPorSlotTodosLosAnios(reuniones, areaId, 8)
  const anios = [...new Set(reuniones.map((r) => r.anio))].sort((a, b) => a - b).map(String)
  const anioMasReciente = anios[anios.length - 1]
  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-stone-800">Tendencia por día de REUNION</h2>
      <p className="mb-4 text-xs text-stone-400">Cada horario por separado (no se mezclan entre sí), con una curva por año para comparar el mismo período.</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {slots.map((slot) => {
          const mesesPorEtiqueta = new Map(slot.puntos.map((p) => [p.etiqueta, p.mes]))
          const promedioAnioActual = promedioColumna(slot.puntos, anioMasReciente)
          return (
          <div key={`${slot.diaSemanaNum}-${slot.hora}`} className="rounded-xl border border-stone-100 p-3">
            <h3 className="mb-2 text-sm font-semibold text-stone-700">{slot.etiqueta}</h3>
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={slot.puntos} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="etiqueta"
                    tick={<TickSemana mesesPorEtiqueta={mesesPorEtiqueta} chico />}
                    height={34}
                    stroke="#94a3b8"
                    interval={3}
                  />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" width={40} />
                  <Tooltip formatter={(v) => formatNumero(Number(v))} />
                  {anios.map((anio, i) => {
                    const esActual = anio === anioMasReciente
                    const posDesdeElFinal = anios.length - 1 - i
                    return (
                      <Line
                        key={anio}
                        type="monotone"
                        dataKey={anio}
                        name={anio}
                        stroke={esActual ? COLOR_ACTUAL : COLORES_ANTERIORES[(posDesdeElFinal - 1) % COLORES_ANTERIORES.length]}
                        strokeWidth={esActual ? 2 : 1.5}
                        strokeDasharray={esActual ? undefined : '5 4'}
                        dot={esActual ? { r: 2 } : false}
                        connectNulls
                      />
                    )
                  })}
                  {promedioAnioActual !== null && (
                    <ReferenceLine
                      y={promedioAnioActual}
                      stroke={COLOR_ACTUAL}
                      strokeWidth={1.25}
                      strokeDasharray="5 3"
                      ifOverflow="extendDomain"
                      label={{
                        value: `Prom.: ${formatNumero(Math.round(promedioAnioActual))}`,
                        position: 'insideBottomRight',
                        fontSize: 9,
                        fill: COLOR_ACTUAL,
                      }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
          )
        })}
      </div>
    </div>
  )
}
