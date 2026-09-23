import { formatPorcentaje } from '../lib/format'

export default function DeltaBadge({ valor, etiqueta }: { valor: number | null; etiqueta: string }) {
  if (valor === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-400">
        {etiqueta}: sin datos
      </span>
    )
  }
  const positivo = valor >= 0
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
        positivo ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
      }`}
      title={etiqueta}
    >
      {positivo ? '▲' : '▼'} {formatPorcentaje(valor)} <span className="font-normal opacity-70">{etiqueta}</span>
    </span>
  )
}
