// Edge Function: administración de usuarios (solo super_admin).
//
// Centraliza todas las acciones que requieren la service_role key (crear/eliminar
// usuarios de Auth, restablecer claves, listar todos los perfiles) — esa clave vive
// SOLO acá, en el entorno de la función, y nunca llega al navegador. Cada request se
// valida primero contra la sesión real del usuario que llama, y se exige que su
// `perfiles.rol` sea 'super_admin' antes de ejecutar cualquier acción.
//
// Variables de entorno SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY las
// inyecta Supabase automáticamente en toda Edge Function — no hace falta configurarlas.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonOk(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function jsonError(mensaje: string, status = 400) {
  return new Response(JSON.stringify({ error: mensaje }), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

const PERMISOS_DEFECTO = { ingresar: true, explorar: true }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return jsonError('No autorizado.', 401)

    // Cliente "como el usuario que llama" — solo para validar quién es y su rol.
    const clienteUsuario = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    })
    const {
      data: { user: solicitante },
      error: errUsuario,
    } = await clienteUsuario.auth.getUser()
    if (errUsuario || !solicitante) return jsonError('Sesión inválida.', 401)

    const { data: perfilSolicitante, error: errPerfil } = await clienteUsuario
      .from('perfiles')
      .select('rol')
      .eq('id', solicitante.id)
      .single()
    if (errPerfil || perfilSolicitante?.rol !== 'super_admin') {
      return jsonError('Solo el super usuario puede administrar usuarios.', 403)
    }

    // Cliente admin (service_role) — recién acá se usan permisos elevados.
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

    const { accion, ...datos } = await req.json()

    switch (accion) {
      case 'listar': {
        const { data: listaAuth, error: errAuth } = await admin.auth.admin.listUsers({ perPage: 1000 })
        if (errAuth) throw errAuth
        const { data: perfiles, error: errPerfiles } = await admin
          .from('perfiles')
          .select('id, nombre, rol, permisos')
        if (errPerfiles) throw errPerfiles
        const perfilesPorId = new Map(perfiles.map((p) => [p.id, p]))
        const usuarios = listaAuth.users
          .map((u) => {
            const p = perfilesPorId.get(u.id)
            return {
              id: u.id,
              email: u.email ?? '',
              nombre: p?.nombre ?? u.email ?? '(sin nombre)',
              rol: p?.rol ?? 'pastor',
              permisos: p?.permisos ?? PERMISOS_DEFECTO,
              ultimoAcceso: u.last_sign_in_at,
            }
          })
          .sort((a, b) => a.nombre.localeCompare(b.nombre))
        return jsonOk({ usuarios })
      }

      case 'crear': {
        const { email, clave, nombre, rol, permisos } = datos
        if (!email || !clave || !nombre) return jsonError('Faltan datos (correo, clave, nombre).', 400)
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password: clave,
          email_confirm: true,
          user_metadata: { nombre, rol: rol || 'pastor' },
        })
        if (error) throw error
        // El trigger handle_new_user ya crea la fila en perfiles con nombre/rol; acá solo
        // completamos los permisos si vinieron distintos del default.
        if (permisos && data.user) {
          const { error: errUpd } = await admin.from('perfiles').update({ permisos }).eq('id', data.user.id)
          if (errUpd) throw errUpd
        }
        return jsonOk({ id: data.user?.id })
      }

      case 'actualizarPerfil': {
        const { id, rol, permisos } = datos
        if (!id) return jsonError('Falta el id del usuario.', 400)
        if (id === solicitante.id && rol && rol !== 'super_admin') {
          return jsonError('No puedes quitarte a ti mismo el rol de super usuario.', 400)
        }
        const cambios: Record<string, unknown> = {}
        if (rol) cambios.rol = rol
        if (permisos) cambios.permisos = permisos
        if (Object.keys(cambios).length === 0) return jsonError('Nada que actualizar.', 400)
        const { error } = await admin.from('perfiles').update(cambios).eq('id', id)
        if (error) throw error
        return jsonOk({})
      }

      case 'restablecerClave': {
        const { id, clave } = datos
        if (!id || !clave) return jsonError('Falta el id o la nueva clave.', 400)
        const { error } = await admin.auth.admin.updateUserById(id, { password: clave })
        if (error) throw error
        return jsonOk({})
      }

      case 'eliminar': {
        const { id } = datos
        if (!id) return jsonError('Falta el id del usuario.', 400)
        if (id === solicitante.id) return jsonError('No puedes eliminar tu propia cuenta.', 400)
        const { error } = await admin.auth.admin.deleteUser(id)
        if (error) throw error
        return jsonOk({})
      }

      default:
        return jsonError(`Acción desconocida: ${accion}`, 400)
    }
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : 'Error inesperado.', 500)
  }
})
