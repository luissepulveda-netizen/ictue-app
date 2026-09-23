/** Marca ICTUE: ícono real (frontend/public/logo-ictue.jpg) recortado a círculo por CSS
 * — el archivo trae unas esquinas a cuadros (transparencia que no se guardó bien al
 * exportar a JPG) que quedan fuera del círculo inscrito, así que el recorte las oculta. */
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <img
      src="/logo-ictue.jpg"
      alt="ICTUE"
      className={`${className} shrink-0 rounded-full object-cover`}
    />
  )
}

export function LogoConTexto({
  markClassName = 'h-9 w-9',
  textClassName = 'text-lg',
  subtitle,
}: {
  markClassName?: string
  textClassName?: string
  subtitle?: string
}) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark className={markClassName} />
      <div>
        <p className={`font-extrabold leading-tight tracking-tight text-stone-800 ${textClassName}`}>ICTUE</p>
        {subtitle && <p className="text-xs leading-tight text-stone-400">{subtitle}</p>}
      </div>
    </div>
  )
}
