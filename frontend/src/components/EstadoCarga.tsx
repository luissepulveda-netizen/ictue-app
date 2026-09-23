export function Cargando({ mensaje = 'Cargando datos…' }: { mensaje?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-stone-400">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-stone-200 border-t-red-500" />
      <p className="text-sm">{mensaje}</p>
    </div>
  )
}

export function ErrorCarga({ mensaje }: { mensaje: string }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
      No se pudieron cargar los datos: {mensaje}
    </div>
  )
}
