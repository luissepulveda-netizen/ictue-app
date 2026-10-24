import { useEffect, useState, type FormEvent } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { Cargando } from '../components/EstadoCarga'

const ROLES = ['super_admin', 'admin', 'pastor', 'lider']

interface Usuario {
  id: string
  email: string
  nombre: string
  rol: string
  permisos: { ingresar: boolean; explorar: boolean }
  ultimoAcceso: string | null
}

async function llamarAdmin<T = unknown>(accion: string, datos: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-usuarios', { body: { accion, ...datos } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const cuerpo = await error.context.json().catch(() => null)
      throw new Error(cuerpo?.error ?? error.message)
    }
    throw error
  }
  return data as T
}

export default function AdminUsuarios() {
  const { session } = useAuth()
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<string | null>(null)

  async function cargar() {
    setCargando(true)
    setError(null)
    try {
      const { usuarios } = await llamarAdmin<{ usuarios: Usuario[] }>('listar')
      setUsuarios(usuarios)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la lista de usuarios.')
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    cargar()
  }, [])

  function avisar(texto: string) {
    setMensaje(texto)
    setTimeout(() => setMensaje(null), 4000)
  }

  async function cambiarRol(u: Usuario, rol: string) {
    try {
      await llamarAdmin('actualizarPerfil', { id: u.id, rol })
      setUsuarios((lista) => lista?.map((x) => (x.id === u.id ? { ...x, rol } : x)) ?? null)
      avisar(`Rol de ${u.nombre} actualizado.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el rol.')
    }
  }

  async function cambiarPermiso(u: Usuario, campo: 'ingresar' | 'explorar', valor: boolean) {
    const permisos = { ...u.permisos, [campo]: valor }
    try {
      await llamarAdmin('actualizarPerfil', { id: u.id, permisos })
      setUsuarios((lista) => lista?.map((x) => (x.id === u.id ? { ...x, permisos } : x)) ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo actualizar el permiso.')
    }
  }

  async function restablecerClave(u: Usuario) {
    const clave = window.prompt(`Nueva clave para ${u.nombre} (${u.email}):`)
    if (!clave) return
    try {
      await llamarAdmin('restablecerClave', { id: u.id, clave })
      avisar(`Clave de ${u.nombre} restablecida.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo restablecer la clave.')
    }
  }

  async function eliminar(u: Usuario) {
    if (!window.confirm(`¿Eliminar la cuenta de ${u.nombre} (${u.email})? Esta acción no se puede deshacer.`)) return
    try {
      await llamarAdmin('eliminar', { id: u.id })
      setUsuarios((lista) => lista?.filter((x) => x.id !== u.id) ?? null)
      avisar(`Cuenta de ${u.nombre} eliminada.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar el usuario.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-stone-800">⚙️ Administración de usuarios</h1>
        <p className="mt-1 text-sm text-stone-500">
          Crea cuentas, cambia roles y permisos, restablece claves o elimina usuarios. Solo el super usuario ve esta
          sección.
        </p>
      </div>

      {mensaje && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">{mensaje}</p>}
      {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}

      <CrearUsuario
        onCreado={() => {
          avisar('Usuario creado.')
          cargar()
        }}
        onError={(m) => setError(m)}
      />

      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-sm font-semibold text-stone-700">Usuarios existentes</h2>
        {cargando ? (
          <Cargando />
        ) : !usuarios || usuarios.length === 0 ? (
          <p className="text-sm text-stone-400">No hay usuarios.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs uppercase text-stone-400">
                  <th className="py-2 pr-2">Nombre</th>
                  <th className="px-2 py-2">Correo</th>
                  <th className="px-2 py-2">Rol</th>
                  <th className="px-2 py-2 text-center">Ingresar</th>
                  <th className="px-2 py-2 text-center">Explorar</th>
                  <th className="px-2 py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((u) => (
                  <tr key={u.id} className="border-b border-stone-100">
                    <td className="py-2 pr-2 font-medium text-stone-700">
                      {u.nombre}
                      {u.id === session?.user.id && <span className="ml-1 text-xs text-stone-400">(tú)</span>}
                    </td>
                    <td className="px-2 py-2 text-stone-500">{u.email}</td>
                    <td className="px-2 py-2">
                      <select
                        value={u.rol}
                        onChange={(e) => cambiarRol(u, e.target.value)}
                        disabled={u.id === session?.user.id}
                        className="rounded-lg border border-stone-300 px-2 py-1 text-sm disabled:opacity-50"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={u.rol === 'super_admin' || u.permisos.ingresar}
                        disabled={u.rol === 'super_admin'}
                        onChange={(e) => cambiarPermiso(u, 'ingresar', e.target.checked)}
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={u.rol === 'super_admin' || u.permisos.explorar}
                        disabled={u.rol === 'super_admin'}
                        onChange={(e) => cambiarPermiso(u, 'explorar', e.target.checked)}
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => restablecerClave(u)}
                          className="rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100"
                        >
                          Restablecer clave
                        </button>
                        <button
                          onClick={() => eliminar(u)}
                          disabled={u.id === session?.user.id}
                          className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function CrearUsuario({ onCreado, onError }: { onCreado: () => void; onError: (m: string) => void }) {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [rol, setRol] = useState('pastor')
  const [permisoIngresar, setPermisoIngresar] = useState(true)
  const [permisoExplorar, setPermisoExplorar] = useState(true)
  const [creando, setCreando] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setCreando(true)
    try {
      await llamarAdmin('crear', {
        nombre,
        email,
        clave,
        rol,
        permisos: { ingresar: permisoIngresar, explorar: permisoExplorar },
      })
      setNombre('')
      setEmail('')
      setClave('')
      setRol('pastor')
      setPermisoIngresar(true)
      setPermisoExplorar(true)
      onCreado()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'No se pudo crear el usuario.')
    } finally {
      setCreando(false)
    }
  }

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-stone-700">Crear nuevo usuario</h2>
      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-stone-500">Nombre</label>
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-stone-500">Correo</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            placeholder="persona@ictue.cl"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-stone-500">Clave inicial</label>
          <input
            required
            minLength={6}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            placeholder="mínimo 6 caracteres"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-stone-500">Rol</label>
          <select
            value={rol}
            onChange={(e) => setRol(e.target.value)}
            className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-4 sm:col-span-2 lg:col-span-2">
          <label className="flex items-center gap-1.5 text-sm text-stone-600">
            <input type="checkbox" checked={permisoIngresar} onChange={(e) => setPermisoIngresar(e.target.checked)} />
            Puede ingresar asistencia
          </label>
          <label className="flex items-center gap-1.5 text-sm text-stone-600">
            <input type="checkbox" checked={permisoExplorar} onChange={(e) => setPermisoExplorar(e.target.checked)} />
            Puede explorar estadísticas
          </label>
        </div>
        <div className="flex items-end sm:col-span-2 lg:col-span-2 lg:justify-end">
          <button
            type="submit"
            disabled={creando}
            className="rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {creando ? 'Creando…' : 'Crear usuario'}
          </button>
        </div>
      </form>
    </section>
  )
}
