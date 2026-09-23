# Look & Feel — Asistencia ICTUE

Guía de estilo extraída directamente del código de esta app, para reutilizar tal cual en
una app complementaria y que ambas se vean como una sola familia de productos.

## 1. Stack de estilos

- **Tailwind CSS v4**, integrado vía plugin de Vite (`@tailwindcss/vite`) — **no** hay
  `tailwind.config.js`; los tokens se declaran directo en el CSS con `@theme`.
- Fuente: la del sistema, sin cargar ninguna fuente externa (carga instantánea, se ve
  nativa en cualquier dispositivo).

`src/index.css` (copiar tal cual en la app nueva):
```css
@import "tailwindcss";

@theme {
  --font-sans: 'Segoe UI', system-ui, Roboto, sans-serif;
}

html {
  color-scheme: light;
}

body {
  margin: 0;
  background-color: #f6f5f2;
  color: #1f2430;
}

* {
  box-sizing: border-box;
}
```

`vite.config.ts`:
```ts
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
})
```

## 2. Paleta de colores

**Color de marca: rojo** (del logo ICTUE). Se usa `red-*` de Tailwind para todo lo
interactivo/protagonista, y **`stone-*`** (no `slate-*`, que es más frío/azulado) para
todos los grises de texto y bordes — esta combinación cálida es la que le da personalidad
a la app. `orange-600` aparece solo como segundo color del degradado del hero.

| Uso | Clase Tailwind | Hex aproximado |
|---|---|---|
| Acción primaria / marca | `red-600` | `#dc2626` |
| Hover de acción primaria | `red-700` | `#b91c1c` |
| Degradado del hero (inicio → fin) | `from-red-600 via-red-600 to-orange-600` | `#dc2626 → #ea580c` |
| Foco de inputs | `ring-red-100` / `border-red-500` | — |
| Texto principal | `stone-800` | `#292524` |
| Texto secundario | `stone-600` / `stone-500` | `#57534e` / `#78716c` |
| Texto terciario / metadata | `stone-400` | `#a8a29e` |
| Bordes de tarjetas/inputs | `stone-200` / `stone-300` | `#e7e5e4` / `#d6d3d1` |
| Fondos sutiles (chips, filas hover) | `stone-50` / `stone-100` | `#fafaf9` / `#f5f5f4` |
| Fondo general de la app | — (hardcoded) | `#f6f5f2` |
| Delta positivo (▲) | `emerald-600` texto / `emerald-50` fondo | — |
| Delta negativo (▼) | `rose-600` texto / `rose-50` fondo | — |
| Error / alerta | `rose-700` texto / `rose-50` fondo / `rose-200` borde | — |

**Regla de oro:** el verde/rojo de las variaciones (▲/▼) es **independiente** del rojo de
marca — nunca usar el rojo de marca para indicar "negativo", para no generar ambigüedad
visual entre "esto es la marca" y "esto bajó".

### Colores de gráficos (Recharts, no son clases Tailwind sino props `stroke`/`fill`)

```ts
const COLOR_ACTUAL = '#dc2626'                          // serie/año actual: línea sólida gruesa
const COLOR_ANTERIOR = '#94a3b8'                          // una sola serie de comparación
const COLORES_ANTERIORES = ['#78716c', '#a8a29e', '#d6d3d1'] // 2+ series históricas (multi-año), de más a menos reciente
// grid de fondo de los gráficos:
const GRID_STROKE = '#f1f5f9'
// ejes:
const EJE_STROKE = '#a8a29e' // (o '#94a3b8' en vistas más antiguas del código — equivalentes)
```
Convención: la serie/año **actual** siempre en `COLOR_ACTUAL` con línea sólida gruesa
(`strokeWidth={2.5}`) y punto (`dot={{ r: 3 }}`); las series de comparación en gris con
línea más fina (`strokeWidth={1.75}`) y punteada (`strokeDasharray="5 4"`), sin punto
(`dot={false}`) — así el ojo va directo a "lo de ahora" sin esfuerzo.

## 3. Tipografía

- Familia: la del sistema (`--font-sans` de arriba) — cero fuentes externas.
- Números protagonistas (el dato más importante de una tarjeta): `text-5xl sm:text-6xl
  font-bold tabular-nums`.
- Desglose secundario (dentro de la misma tarjeta): `text-xl font-bold tabular-nums`.
- Títulos de sección: `text-base font-semibold text-stone-800`.
- Etiquetas de campo / metadata: `text-xs font-medium text-stone-500`, a veces
  `uppercase tracking-wide` cuando van sobre fondo de color (ej. dentro del hero rojo).
- Cuerpo de texto normal: `text-sm text-stone-600`.
- `tabular-nums` siempre en números que cambian dinámicamente (evita que la tarjeta
  "salte" de ancho al refrescar datos).

## 4. Componentes reutilizables (copiar el patrón)

### Tarjeta "hero" (dato protagonista con degradado de marca)
```tsx
<section className="overflow-hidden rounded-2xl bg-gradient-to-br from-red-600 via-red-600 to-orange-600 text-white shadow-lg shadow-red-900/10">
  <div className="p-6 sm:p-8">
    <p className="text-sm font-medium uppercase tracking-wide text-red-100">Etiqueta</p>
    <h1 className="mt-1 text-lg font-semibold sm:text-xl">Título del periodo</h1>
    <p className="text-5xl font-bold tabular-nums sm:text-6xl">1.234</p>
  </div>
  {/* franja de desglose, opcional */}
  <div className="grid grid-cols-2 gap-px bg-red-400/30 sm:grid-cols-4">
    <div className="bg-red-700/40 px-4 py-3">…</div>
  </div>
</section>
```

### Tarjeta blanca estándar
```tsx
<section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">…</section>
```

### Badge de variación (▲/▼ %) — `components/DeltaBadge.tsx`
```tsx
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
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
      positivo ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
    }`}>
      {positivo ? '▲' : '▼'} {valor.toFixed(1)}% <span className="font-normal opacity-70">{etiqueta}</span>
    </span>
  )
}
```

### Botón primario
```tsx
<button className="rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
```

### Chip/filtro seleccionable (pills de navegación entre vistas)
```tsx
<button className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
  activo ? 'bg-red-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
}`}>
```

### Input / select estándar
```tsx
<input className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" />
```

### Selector sobre fondo de color (dentro del hero)
```tsx
<select className="rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-sm font-medium text-white outline-none backdrop-blur [color-scheme:dark]">
  <option className="text-stone-800">…</option> {/* las opciones del dropdown siguen claras */}
</select>
```

### Spinner de carga — `components/EstadoCarga.tsx`
```tsx
<div className="h-8 w-8 animate-spin rounded-full border-4 border-stone-200 border-t-red-500" />
```

### Encabezado + navegación (`components/Layout.tsx`)
```tsx
<header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
  <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
    {/* Logo + wordmark a la izquierda, acciones a la derecha */}
  </div>
  <nav className="mx-auto flex max-w-6xl gap-1 px-4 pb-2">
    {/* mismo patrón de "chip seleccionable" de arriba, item activo = bg-red-600 text-white */}
  </nav>
</header>
<main className="mx-auto max-w-6xl px-4 py-6">…</main>
```
Fondo general de la página: `bg-gradient-to-b from-red-50/60 via-[#faf7f2] to-[#faf7f2]`
(un lavado muy sutil del color de marca arriba, que se funde a un blanco cálido).

## 5. Logo — `components/Logo.tsx`

Ícono real: archivo `frontend/public/logo-ictue.jpg` (círculo rojo, ícono blanco). El
archivo tiene fondo tipo cuadriculado fuera del círculo (transparencia mal exportada a
JPG) — se oculta recortando a círculo por CSS, sin tocar el archivo:

```tsx
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <img src="/logo-ictue.jpg" alt="ICTUE" className={`${className} shrink-0 rounded-full object-cover`} />
  )
}

export function LogoConTexto({ markClassName = 'h-9 w-9', textClassName = 'text-lg', subtitle }: {
  markClassName?: string; textClassName?: string; subtitle?: string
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
```
Para la app complementaria: copiar `logo-ictue.jpg` a su propio `public/`, y cambiar el
texto "ICTUE" solo si la app complementaria representa otra marca — si es del mismo
ministerio, dejar el mismo wordmark para reforzar que son la misma familia de apps.

## 6. Radios, sombras y espaciado

| Elemento | Clase |
|---|---|
| Tarjetas grandes (hero, secciones) | `rounded-2xl` |
| Tarjetas chicas / inputs / botones | `rounded-lg` |
| Avatares, badges, chips de navegación | `rounded-full` |
| Sombra de tarjeta blanca estándar | `shadow-sm` |
| Sombra del hero | `shadow-lg shadow-red-900/10` |
| Sombra de modal/login | `shadow-xl shadow-red-900/5` |
| Separación entre secciones verticales | `space-y-6` |
| Padding interno de tarjetas | `p-6` (grandes) / `p-5` (compactas) |
| Grillas responsivas de tarjetas | `grid gap-6 lg:grid-cols-3` (2 col contenido + 1 col aside) |

## 7. Contenedor y responsive

- Ancho máximo de contenido: `max-w-6xl` centrado (`mx-auto`), con `px-4` de margen lateral.
- Login/formularios angostos: `max-w-sm`.
- Mobile-first: las clases base son para mobile, con variantes `sm:`/`lg:` para escritorio
  (ej. `grid-cols-2 sm:grid-cols-4`, `text-5xl sm:text-6xl`).

## 8. Tono de la copy (textos de la interfaz)

- Español neutro, tono cercano pero profesional — nunca informal en exceso.
- Los mensajes de análisis automático están en `lib/insights.ts`: frases cortas,
  concretas, con números formateados con separador de miles local (`Intl.NumberFormat('es-CL')`),
  y comparaciones explícitas ("X% más/menos que…", nunca solo el número).
- Estados vacíos y de error, breves y sin jerga técnica (ej. "Aún no hay reuniones
  registradas.", "No se pudieron cargar los datos: …").

---
Para el detalle de patrones de *lógica* (no de estilo) — modelo de datos, agregaciones,
comparativos — ver `ESPECIFICACION_TECNICA.md` en este mismo directorio.
