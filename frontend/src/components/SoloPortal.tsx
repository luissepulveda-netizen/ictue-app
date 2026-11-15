import { useEffect, useState } from 'react'
import { PORTAL_URL } from '../lib/acceso'
import { LogoMark } from './Logo'

/**
 * Sin sesión (o sin perfil): el acceso es solo por el Portal ICTUE.
 * Redirige solo después de unos segundos, con botón para ir de inmediato.
 */
export default function SoloPortal({ sinPerfil = false }: { sinPerfil?: boolean }) {
  const [segundos, setSegundos] = useState(sinPerfil ? null : 4)

  useEffect(() => {
    if (segundos === null) return
    if (segundos <= 0) {
      window.location.href = PORTAL_URL
      return
    }
    const t = setTimeout(() => setSegundos(segundos - 1), 1000)
    return () => clearTimeout(t)
  }, [segundos])

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-stone-100 via-red-50 to-orange-50 px-4">
      <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-xl shadow-red-900/5">
        <LogoMark className="mx-auto h-16 w-16 shadow-md ring-4 ring-white" />
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-red-600">Estadística Conteo</p>
        <h1 className="mt-1 text-xl font-bold text-stone-800">{sinPerfil ? 'Tu cuenta no tiene acceso' : 'Entra por el Portal ICTUE'}</h1>
        <p className="mt-2 text-sm text-stone-600">
          {sinPerfil
            ? 'Pide al superusuario o a un administrador que te asigne un perfil en el Portal ICTUE.'
            : 'Ahora todas las aplicaciones de la Administración ICTUE se abren desde un solo lugar, con tu mismo usuario y perfil.'}
        </p>
        <a
          href={PORTAL_URL}
          className="mt-5 flex h-12 items-center justify-center rounded-xl bg-gradient-to-r from-red-600 to-orange-600 text-base font-semibold text-white shadow-md shadow-red-900/20 hover:from-red-700 hover:to-orange-700"
        >
          Ir al Portal ICTUE →
        </a>
        {segundos !== null && <p className="mt-3 text-xs text-stone-400">Te llevamos en {segundos} s…</p>}
      </div>
    </div>
  )
}
