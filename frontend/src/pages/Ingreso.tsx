import { useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { Cargando, ErrorCarga } from '../components/EstadoCarga'
import { agruparReuniones } from '../lib/aggregate'
import { formatFechaCorta, formatHora, formatNumero, capitalizar, formatFechaLarga } from '../lib/format'

function hoyISO() {
  const d = new Date()
  return d.toISOString().slice(0, 10)
}

const PRESETS = [
  { etiqueta: 'Dom 11:00 (1)', hora: '11:00', seccion: 1 },
  { etiqueta: 'Dom 18:30 (2)', hora: '18:30', seccion: 2 },
  { etiqueta: 'Mar 19:30', hora: '19:30', seccion: 1 },
  { etiqueta: 'Jue 19:30', hora: '19:30', seccion: 1 },
]

export default function Ingreso() {
  const { filas, areas, loading, error, refrescar } = useData()
  const { session } = useAuth()

  const reuniones = useMemo(() => agruparReuniones(filas), [filas])
  const areasActivas = useMemo(() => areas.filter((a) => a.activo), [areas])

  const expositoresConocidos = useMemo(() => {
    const set = new Set<string>()
    for (const r of reuniones) if (r.expositor) set.add(r.expositor)
    return [...set].sort()
  }, [reuniones])

  const [fecha, setFecha] = useState(hoyISO())
  const [hora, setHora] = useState('11:00')
  const [seccion, setSeccion] = useState(1)
  const [expositor, setExpositor] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [suspendida, setSuspendida] = useState(false)
  const [valores, setValores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const reunionExistente = useMemo(
    () => reuniones.find((r) => r.fecha === fecha && r.hora.slice(0, 5) === hora && r.seccion === seccion) ?? null,
    [reuniones, fecha, hora, seccion],
  )

  function cargarParaEdicion(r: NonNullable<typeof reunionExistente>) {
    setFecha(r.fecha)
    setHora(r.hora.slice(0, 5))
    setSeccion(r.seccion)
    setExpositor(r.expositor ?? '')
    setObservaciones(r.observaciones ?? '')
    setSuspendida((r.observaciones ?? '').toLowerCase().includes('suspendida'))
    const nuevosValores: Record<string, string> = {}
    for (const [areaId, info] of r.areas) {
      if (info.cantidad !== null) nuevosValores[areaId] = String(info.cantidad)
    }
    setValores(nuevosValores)
    setMensaje(null)
  }

  function limpiarFormulario() {
    setExpositor('')
    setObservaciones('')
    setSuspendida(false)
    setValores({})
  }

  async function handleGuardar() {
    setGuardando(true)
    setMensaje(null)
    try {
      const { data: reunionRow, error: errReunion } = await supabase
        .from('reuniones')
        .upsert(
          {
            fecha,
            hora: hora + ':00',
            seccion,
            expositor: expositor.trim() || null,
            observaciones: suspendida ? (observaciones.trim() || 'Reunión suspendida') : observaciones.trim() || null,
            created_by: session?.user.id,
          },
          { onConflict: 'fecha,hora,seccion' },
        )
        .select()
        .single()
      if (errReunion) throw errReunion

      if (!suspendida) {
        const filasAsistencia = areasActivas
          .filter((a) => valores[a.id] !== undefined && valores[a.id] !== '')
          .map((a) => ({
            reunion_id: reunionRow.id,
            area_id: a.id,
            cantidad: Number(valores[a.id]),
            created_by: session?.user.id,
          }))
        if (filasAsistencia.length > 0) {
          const { error: errAsist } = await supabase
            .from('asistencia')
            .upsert(filasAsistencia, { onConflict: 'reunion_id,area_id' })
          if (errAsist) throw errAsist
        }
      }

      await refrescar()
      setMensaje({ tipo: 'ok', texto: '¡Asistencia guardada correctamente!' })
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'Error al guardar' })
    } finally {
      setGuardando(false)
    }
  }

  if (loading) return <Cargando />
  if (error) return <ErrorCarga mensaje={error} />

  const ultimasReuniones = [...reuniones].reverse().slice(0, 8)

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-2">
        <h1 className="mb-1 text-lg font-semibold text-stone-800">Ingresar asistencia</h1>
        <p className="mb-5 text-sm text-stone-500">
          {reunionExistente
            ? 'Ya existe una reunión para esta fecha y horario: estás editando sus datos.'
            : 'Completa los datos de la reunión y la cantidad de personas por área.'}
        </p>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-1">
            <label className="mb-1 block text-xs font-medium text-stone-500">Fecha</label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Hora</label>
            <input
              type="time"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Sección</label>
            <select
              value={seccion}
              onChange={(e) => setSeccion(Number(e.target.value))}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.etiqueta}
              type="button"
              onClick={() => {
                setHora(p.hora)
                setSeccion(p.seccion)
              }}
              className="rounded-full border border-stone-200 px-3 py-1 text-xs font-medium text-stone-500 hover:border-red-300 hover:text-red-600"
            >
              {p.etiqueta}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Expositor</label>
            <input
              list="expositores"
              value={expositor}
              onChange={(e) => setExpositor(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              placeholder="Nombre del expositor"
            />
            <datalist id="expositores">
              {expositoresConocidos.map((e) => (
                <option key={e} value={e} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-500">Observaciones</label>
            <input
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              placeholder="Ej: Conferencia, bautismos, etc."
            />
          </div>
        </div>

        <label className="mt-4 flex items-center gap-2 text-sm text-stone-600">
          <input type="checkbox" checked={suspendida} onChange={(e) => setSuspendida(e.target.checked)} />
          Esta reunión fue suspendida (no hubo asistencia)
        </label>

        {!suspendida && (
          <div className="mt-5">
            <h2 className="mb-2 text-sm font-semibold text-stone-700">Asistencia por área de servicio</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {areasActivas.map((a) => (
                <div key={a.id} className="flex items-center gap-3 rounded-lg border border-stone-200 px-3 py-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: a.color }}
                  />
                  <label className="flex-1 text-sm text-stone-600">{a.nombre}</label>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={valores[a.id] ?? ''}
                    onChange={(e) => setValores((v) => ({ ...v, [a.id]: e.target.value }))}
                    className="w-24 rounded-md border border-stone-300 px-2 py-1 text-right text-sm"
                    placeholder="—"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {mensaje && (
          <p className={`mt-4 text-sm font-medium ${mensaje.tipo === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>
            {mensaje.texto}
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <button
            onClick={handleGuardar}
            disabled={guardando}
            className="rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <button
            onClick={limpiarFormulario}
            type="button"
            className="rounded-lg px-4 py-2 text-sm font-medium text-stone-500 hover:bg-stone-100"
          >
            Limpiar
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-stone-700">Reuniones recientes</h2>
        <p className="mb-3 text-xs text-stone-400">Haz clic en una para corregirla.</p>
        <ul className="space-y-1">
          {ultimasReuniones.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => cargarParaEdicion(r)}
                className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-stone-50"
                title={capitalizar(formatFechaLarga(r.fecha))}
              >
                <span className="font-medium text-stone-700">{formatFechaCorta(r.fecha)}</span>{' '}
                <span className="text-stone-400">{formatHora(r.hora)} h</span>
                <span className="ml-2 text-xs text-stone-400">
                  {[...r.areas.values()]
                    .filter((a) => a.esPrincipal)
                    .map((a) => formatNumero(a.cantidad))
                    .join('')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
