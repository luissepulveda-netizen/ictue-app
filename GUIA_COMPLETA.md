# Guía completa — Asistencia ICTUE

> Documento único que consolida **arquitectura, look & feel, accesos y todas las
> instrucciones operativas** del proyecto "Asistencia ICTUE" (estadística de asistencia
> de reuniones de la Iglesia Cristo Tu Única Esperanza). Reemplaza y unifica
> `ARQUITECTURA_REFERENCIA.md`, `ESPECIFICACION_TECNICA.md`, `ACCESOS_BASE_DE_DATOS.md` y
> `LOOK_AND_FEEL.md` en un solo lugar. Sirve tanto para entender el proyecto actual como
> para replicar el patrón en una app nueva (propia o complementaria sobre la misma base
> de datos).

## Índice

0. [Resumen y enlaces](#0-resumen-y-enlaces)
1. [Stack y arquitectura general](#1-stack-y-arquitectura-general)
2. [Modelo de datos](#2-modelo-de-datos)
3. [Accesos a la base de datos](#3-accesos-a-la-base-de-datos)
4. [Estructura de carpetas del frontend](#4-estructura-de-carpetas-del-frontend)
5. [Patrones de agregación y comparación temporal](#5-patrones-de-agregación-y-comparación-temporal)
6. [Funcionalidades actuales del panel](#6-funcionalidades-actuales-del-panel)
7. [Look & feel (sistema de diseño)](#7-look--feel-sistema-de-diseño)
8. [Despliegue (Vercel) — instrucciones y gotchas](#8-despliegue-vercel--instrucciones-y-gotchas)
9. [Pipeline de datos (Excel → Supabase)](#9-pipeline-de-datos-excel--supabase)
10. [Checklist para replicar en un proyecto nuevo](#10-checklist-para-replicar-en-un-proyecto-nuevo)
11. [Decisiones de diseño ya probadas (no repetir el ciclo)](#11-decisiones-de-diseño-ya-probadas-no-repetir-el-ciclo)

---

## 0. Resumen y enlaces

- **Qué hace:** registra la asistencia de reuniones (culto principal + ministerios de
  niños/jóvenes/adultos + eventos especiales) por fecha+hora, desglosada por área de
  servicio; muestra un panel con la última reunión ingresada, comparativos justos contra
  períodos anteriores, y tendencias multi-año.
- **Quién lo usa:** pastores/administradores (equipo pequeño, de confianza) para
  ingresar datos; cualquier persona externa puede consultar el panel de Inicio y
  Explorar sin necesidad de login.
- **Enlaces en producción:**
  - **Privado** (con login, incluye "Ingresar asistencia"): https://frontend-nine-lake-56.vercel.app
  - **Público** (solo lectura, sin login): https://ictue-inicio-publico.vercel.app
- **Repositorio local:** este directorio de proyecto, con git inicializado desde
  2026-09-14 (`git log` tiene el historial completo de cambios).
- **Tamaño:** app pequeña (CRUD + agregaciones), sin lógica de negocio pesada ni
  integraciones de terceros que requieran secretos del lado servidor.

---

## 1. Stack y arquitectura general

| Capa | Elección | Por qué |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS v4 | SPA simple, tipado, hot reload rápido |
| Gráficos | Recharts | Suficiente para líneas/barras comparativas, buena integración React |
| Backend/BD/Auth | Supabase (Postgres + Auth + RLS + PostgREST) | Sin servidor propio; RLS reemplaza la capa de autorización |
| Hosting | Vercel (2 proyectos apuntando al mismo repo) | Deploy con CLI, variables de entorno por ambiente |
| Fechas | date-fns | Cálculo de días/semanas entre fechas para comparativos |

**Sin backend Express/Node propio** — el frontend habla directo con Supabase vía
`@supabase/supabase-js`. Regla general: si la app es CRUD + auth + reportes/agregaciones,
Supabase directo desde el frontend alcanza; solo conviene un backend propio si hay lógica
de negocio compleja, secretos de terceros, o procesamiento pesado.

**Por qué Supabase y no un backend propio en Railway/Render:** se empezó con Express +
Postgres en Railway, pero Railway no es gratis indefinidamente (crédito de prueba que se
agota y luego cobra). Supabase tiene plan gratuito real para apps de este tamaño y trae
Auth + API REST + base de datos incluidos, sin mantener un backend custom.

```
                    ┌─────────────────────────┐
                    │   Supabase (Postgres)    │
                    │  tablas + RLS + vista    │
                    └───────────┬─────────────┘
                                │ REST (PostgREST) vía @supabase/supabase-js
              ┌─────────────────┴─────────────────┐
              │                                   │
   ┌──────────▼──────────┐            ┌───────────▼───────────┐
   │  Vercel: app "admin" │            │ Vercel: app "pública"  │
   │  (con login)         │            │ (solo lectura, sin     │
   │  mismo código fuente │            │ login) — mismo código  │
   │  VITE_PUBLIC_HOME    │            │ fuente, otro build      │
   │  no seteado          │            │ VITE_PUBLIC_HOME=true   │
   └──────────────────────┘            └────────────────────────┘
```

**Patrón clave: un solo repo, dos deployments de Vercel**, diferenciados por variables de
entorno de build (ver §8), no por dos repos separados.

---

## 2. Modelo de datos

### 2.1 Esquema real ya aplicado en la base de datos de ICTUE

Tablas en `public` (esquema completo en `supabase/schema.sql` de este proyecto —
**no volver a ejecutarlo**, ya está aplicado):

| Tabla | Descripción | Columnas clave |
|---|---|---|
| `areas_servicio` | Catálogo de áreas (**REUNION** — área principal, mayúsculas sin tilde —, UNT Kids, UNT Teens, UNT Jóvenes, UNT Plus, Mujeres, Hombres, Urbano & Influencers, Vigilia, Kairos) | `id uuid`, `nombre text unique`, `color text`, `orden int`, `activo bool`, `es_principal bool` |
| `reuniones` | Un evento = fecha+hora+sección | `id uuid`, `fecha date`, `hora time`, `seccion smallint`, `expositor text`, `observaciones text`, `created_by uuid` — `unique(fecha,hora,seccion)` |
| `asistencia` | Cruce reunión × área (la medición) | `id uuid`, `reunion_id uuid → reuniones`, `area_id uuid → areas_servicio`, `cantidad int` (puede ser `null`), `observaciones text` — `unique(reunion_id,area_id)` |
| `perfiles` | Datos extra de cada usuario de Auth | `id uuid → auth.users`, `nombre text`, `rol text` |

Vista de lectura plana (la usa el frontend, evita hacer joins a mano):

```sql
select * from v_asistencia
-- columnas: asistencia_id, reunion_id, fecha, dia_semana_num, anio, mes, semana_iso,
-- hora, seccion, expositor, reunion_observaciones, area_id, area_nombre, area_color,
-- area_orden, es_principal, cantidad, asistencia_observaciones, updated_at
```

### 2.2 Políticas de seguridad (RLS) ya activas

```sql
alter table areas_servicio enable row level security;
alter table reuniones enable row level security;
alter table asistencia enable row level security;

-- Lectura pública (anon incluido) — habilita la vista pública sin login.
create policy "areas_select_public" on areas_servicio for select using (true);
create policy "reuniones_select_public" on reuniones for select using (true);
create policy "asistencia_select_public" on asistencia for select using (true);

-- Escritura solo para el equipo autenticado.
create policy "reuniones_insert_auth" on reuniones for insert with check (auth.role() = 'authenticated');
create policy "reuniones_update_auth" on reuniones for update using (auth.role() = 'authenticated');
create policy "reuniones_delete_auth" on reuniones for delete using (auth.role() = 'authenticated');
-- (mismo patrón insert/update/delete para asistencia y areas_servicio)

alter view v_asistencia set (security_invoker = true); -- hereda RLS de las tablas base
```

Decidir **desde el diseño inicial** si habrá vista pública de solo lectura evita tener que
migrar políticas después. Si nunca habrá vista pública, cambiar `using (true)` por
`using (auth.role() = 'authenticated')` en las políticas de select.

### 2.3 Patrón genérico reutilizable ("catálogo + evento + puente")

Para cualquier app nueva con la misma forma ("registrar algo que ocurre en una
fecha/hora, categorizado por tipo"), el mismo esquema en abstracto:

```sql
-- 1. Catálogo de categorías (áreas de servicio, tipos de producto, canales, etc.)
create table categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  color text not null default '#6366f1',
  orden int not null default 0,
  activo boolean not null default true,
  es_principal boolean not null default false, -- la categoría "protagonista" del dashboard
  created_at timestamptz not null default now()
);

-- 2. Eventos (una fecha+hora concreta; UNIQUE evita duplicados)
create table eventos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  hora time not null,
  seccion smallint not null default 1,   -- para distinguir 2+ instancias mismo día/hora
  responsable text,                       -- ej. "expositor"
  observaciones text,
  created_by uuid references perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fecha, hora, seccion)
);

-- 3. Tabla puente (evento x categoría = la medición)
create table mediciones (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos(id) on delete cascade,
  categoria_id uuid not null references categorias(id),
  cantidad int check (cantidad is null or cantidad >= 0), -- null = "sin dato aún"
  observaciones text,
  created_by uuid references perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (evento_id, categoria_id)
);
```

**Por qué esta forma y no una tabla ancha (una columna por categoría):** las categorías
cambian con el tiempo (se agregan/desactivan ministerios, productos, canales) y varias
categorías pueden coexistir en el mismo evento. La tabla puente permite `cantidad = null`
(evento existe pero sin ese dato aún) vs. "no aplica" (no hay fila), lo cual es
información real y se usa en la UI.

---

## 3. Accesos a la base de datos

> ⚠️ **Qué SÍ y qué NO se documenta acá**
> - ✅ URL del proyecto y **anon key**. Son seguras de tener en un archivo: viajan
>   públicas dentro de cualquier app ya desplegada (cualquiera puede verlas abriendo las
>   herramientas de desarrollador del navegador en la app en producción). La seguridad
>   real la da **RLS**, no el secreto de esta clave.
> - ❌ La *service_role key* de Supabase y cualquier token de Vercel **nunca** se
>   guardan en archivos ni en memoria — son credenciales de control total. Si un script
>   puntual las necesita, se piden en el chat en el momento y se usan sin guardarlas.

### 3.1 Conexión a Supabase

```
URL del proyecto:   https://hgdnqesttbhanbpxzfzm.supabase.co
Proyecto (ref):     hgdnqesttbhanbpxzfzm
Organización:       ICTUE (org id wfnsfllnhrbnuymzgbhk)
Anon key (pública): eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhnZG5xZXN0dGJoYW5icHh6ZnptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NTY4MzEsImV4cCI6MjEwMjAzMjgzMX0.aQf5pzPHqLGetHYFJu1jFI6c0rsOyEB3AZf7uuztJqI
```

Cliente en el frontend (`src/supabaseClient.ts`):

```ts
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
```

`.env.local`:

```
VITE_SUPABASE_URL=https://hgdnqesttbhanbpxzfzm.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhnZG5xZXN0dGJoYW5icHh6ZnptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NTY4MzEsImV4cCI6MjEwMjAzMjgzMX0.aQf5pzPHqLGetHYFJu1jFI6c0rsOyEB3AZf7uuztJqI
```

### 3.2 Cuentas de usuario disponibles

Ya existen cuentas en el proyecto de Supabase Auth (tabla `perfiles`):
- `lsepulveda@alaya.cl` — cuenta admin de Luis.
- "Pastor Luis" (rol `pastor`) y "Conferencia 2026" (rol `lider`) — cuentas de un
  proyecto anterior, se mantuvieron intactas.

Para que una app nueva escriba en la misma base, sus usuarios deben iniciar sesión con
`supabase.auth.signInWithPassword({ email, password })` usando una cuenta real de este
mismo proyecto de Auth (reutilizar una existente, o pedir crear una nueva — requiere
service_role key, se usa en el momento sin guardarla).

### 3.3 Vercel

- Cuenta/equipo: `luissepulveda-9005s-projects` (org id `team_NCXBvSPsEj83bSSglKxhceUY`).
- Proyecto **`frontend`** (projectId `prj_GtRr10Fa1t1Yyl1PyizSjjRBNLAc`) → app con login.
- Proyecto **`ictue-inicio-publico`** (projectId `prj_njOW537iFjB0h6cxBHqvf1PAubSO`) →
  app pública sin login.
- Proyectos legados rotos a propósito (de la "Conferencia Favor", agosto 2026):
  `conferencia-2026-panel` y `conferencia-2026-ingreso` — dependían de una tabla que ya
  no existe; el usuario decidió dejarlos así en vez de repararlos o borrarlos.

Una app nueva **no necesita ningún token compartido** — se despliega como su propio
proyecto de Vercel, independiente, apuntando a la misma base de datos con las 2
variables de entorno de la sección 3.1.

---

## 4. Estructura de carpetas del frontend

```
frontend/
├── src/
│   ├── supabaseClient.ts        # cliente único de Supabase (URL + anon key desde env)
│   ├── types.ts                 # tipos de las filas planas que vienen de la vista SQL
│   ├── main.tsx                 # elige qué "app raíz" montar según env vars (ver §8.2)
│   ├── App.tsx                  # app real: maneja sesión + rutas privadas
│   ├── context/
│   │   ├── AuthContext.tsx      # sesión de Supabase Auth (onAuthStateChange)
│   │   └── DataContext.tsx      # carga TODA la data una vez (paginada) y la cachea
│   ├── lib/
│   │   ├── aggregate.ts         # TODA la lógica de agregación/comparación (puro TS, sin JSX)
│   │   ├── insights.ts          # genera frases de análisis en español a partir de aggregate.ts
│   │   ├── genero.ts            # prefijo Pr./Pra. automático para nombres de expositores
│   │   └── format.ts            # formateo de números/fechas (locale es-CL)
│   ├── components/              # UI reutilizable (Layout, DeltaBadge, spinners, Logo)
│   ├── pages/                   # una página por ruta (Dashboard, Explorar, Ingreso, Login)
│   ├── public/
│   │   └── PublicHomeApp.tsx    # app raíz alternativa para el deploy sin login
│   └── dev/
│       ├── FixtureDataProvider.tsx  # datos de ejemplo locales, sin backend
│       └── PreviewApp.tsx           # app raíz alternativa para previsualizar con fixtures
└── public/                      # assets estáticos (logo, JSON de fixtures)
```

**Principio de diseño clave:** toda la lógica de agregación/comparación vive en
`lib/aggregate.ts` como funciones puras `(datos, parámetros) => resultado`, totalmente
desacopladas de React. Esto permite testear la lógica sin levantar la UI, reusarla en
varias páginas, y que los componentes React sean casi solo JSX + `useMemo` llamando a
estas funciones.

---

## 5. Patrones de agregación y comparación temporal

Los problemas genéricos que casi cualquier dashboard de series temporales categorizadas
necesita resolver, con la solución ya probada en este proyecto:

### 5.1 "Instante" vs. "día completo"
Cuando puede haber más de un evento el mismo día (culto de mañana y de tarde), separar
dos conceptos: **instante** (un evento específico, fecha+hora exacta, sumando sus
categorías) y **total del día** (suma de todos los instantes de ese día). Mostrar el
instante como protagonista (número grande) y el total del día como dato de contexto (más
chico), dejando elegir CUÁL instante ver con un selector.

### 5.2 Comparación "vs. periodo anterior" — comparar cosas comparables
Nunca comparar un instante contra "el registro anterior cronológicamente" a secas: si los
eventos no son semanales estrictos, eso mezcla magnitudes distintas y da variaciones sin
sentido. Definir explícitamente la ventana esperada:
- "vs. semana pasada" = **exactamente** fecha-7-días a la misma hora. Si no hay datos,
  mostrar "sin datos", **no** buscar más atrás.
- "vs. mismo período año anterior" = acumulado del mes en curso (desde el día 1 hasta la
  fecha de referencia) contra el mismo mes del año anterior, **truncado a la misma
  cantidad de eventos** (ver 5.3).

### 5.3 Truncar por cantidad de eventos, no por fecha, al comparar meses en curso
Si el mes actual está a medias, un mes completo de un año anterior siempre "gana" de
forma artificial. Solución: contar cuántos eventos-con-dato lleva el mes en curso, y
tomar esa misma cantidad de los primeros eventos del mes comparado (otros años), sea cual
sea la fecha en la que caigan. Para meses ya terminados, no truncar — usar el total
completo.

### 5.4 "Año a la fecha" (year-to-date) para comparativos anuales
Para el total por año, cortar cada año pasado en el mismo día+mes que la fecha de
referencia (no año completo), así el año en curso no se ve artificialmente pequeño al
lado de años completos.

### 5.5 Cuidado: "año a la fecha" ≠ "histórico simple" — no mezclar las dos lógicas
Un cuadro puramente **histórico** (listar el total de cada año/mes, para que el usuario
vea el dato real) es una función DISTINTA de la anterior, aunque se parezcan: un año o
mes ya **terminado** debe mostrarse **completo**, sin truncar — solo el año/mes en curso
queda parcial, y de forma natural (no hace falta cortar a mano: simplemente no existen
eventos futuros en los datos). Reutilizar por error la función de "corte a la fecha" (5.4)
para un listado histórico simple hace que años ya cerrados se vean truncados — esto pasó
de verdad en este proyecto (2026-09-24) y hubo que separar ambas funciones.

### 5.6 Series multi-año, no solo "año vs año-1"
Con 3+ años de histórico, mostrar **todas** las curvas/barras de una vez (una `<Line>`
por año, año más reciente resaltado en el color de marca, anteriores en tonos neutros con
línea punteada) en vez de forzar a elegir un solo año de comparación. Tipo TypeScript con
índice dinámico por año: `{ mes: number; nombreMes: string } & Record<string, number |
string | boolean | null>`, para construir filas `{ mes, nombreMes, '2023': …, '2024': …
}` que Recharts consume directo.

### 5.7 Métricas por "actor" (expositor, vendedor, canal) con ventana móvil
Para rankings tipo "promedio por expositor", usar una ventana móvil de N días terminando
en la fecha que el usuario esté viendo (no un año calendario fijo), y exigir un mínimo de
apariciones para evitar que una sola vez distorsione el promedio. Mostrar siempre
cantidad de eventos + total acumulado + promedio juntos — el promedio solo no permite
juzgar si es representativo.

### 5.8 Línea de referencia (promedio) en gráficos de tendencia
En gráficos de línea por semana/período, agregar una `<ReferenceLine>` horizontal con el
promedio del año en curso ayuda a leer de un vistazo si cada punto está por encima o
debajo del promedio, sin tener que comparar visualmente contra las otras curvas.

---

## 6. Funcionalidades actuales del panel

Resumen del comportamiento ya implementado en Asistencia ICTUE (además de los patrones
genéricos de la sección 5), para no tener que releer el código para saber qué existe:

- **Dashboard (Inicio):** hero con el total de UN instante (fecha+hora seleccionable),
  badges "vs. semana pasada" y "vs. mes {año-1}" con nota explicativa fija, tarjetas
  grandes "Acumulado del año"/"Acumulado del mes" (corte a la fecha) con un cuadro
  compacto al lado mostrando el **histórico completo** de cada año/mes (ver 5.5), badge
  de 🏆 récord histórico por horario, comparativo del horario actual contra su propio
  promedio de 365 días, ranking de expositores (ventana móvil 365 días, 5+ reuniones),
  prefijo automático Pr./Pra. según género del expositor.
- **Explorar:** selector de "Área de servicio" con opción **"Todas"** (suma todas las
  áreas) como valor **por defecto**; vistas: Tendencia semanal (curva por año, semana ISO
  1-52, con línea de referencia del promedio del año en curso y el mes correspondiente
  bajo cada etiqueta de semana), Por día de REUNION (solo martes/jueves/domingo; domingo
  se funde en "mañana" antes de las 13:00 y "tarde"), Comparativo mensual, Acumulado del
  año, Comparativo por año (corte a la fecha), Por expositor (ventana de 2 años).
- **Ingreso:** formulario de carga manual de asistencia por reunión+área, con validación
  de duplicados (fecha+hora+sección ya existente pasa a modo edición).
- El área principal se llama **"REUNION"** (mayúsculas, sin tilde) en todo título/label de
  la UI; en prosa suelta se mantiene "reunión" en minúscula.

---

## 7. Look & feel (sistema de diseño)

### 7.1 Stack de estilos

- **Tailwind CSS v4**, integrado vía plugin de Vite (`@tailwindcss/vite`) — **no** hay
  `tailwind.config.js`; los tokens se declaran directo en el CSS con `@theme`.
- Fuente: la del sistema, sin cargar ninguna fuente externa.

`src/index.css`:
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

### 7.2 Paleta de colores

Color de marca: **rojo** (del logo ICTUE), con **`stone-*`** (no `slate-*`, más frío) para
todos los grises de texto y bordes. `orange-600` aparece solo en el degradado del hero.

| Uso | Clase Tailwind | Hex aproximado |
|---|---|---|
| Acción primaria / marca | `red-600` | `#dc2626` |
| Hover de acción primaria | `red-700` | `#b91c1c` |
| Degradado del hero | `from-red-600 via-red-600 to-orange-600` | `#dc2626 → #ea580c` |
| Foco de inputs | `ring-red-100` / `border-red-500` | — |
| Texto principal | `stone-800` | `#292524` |
| Texto secundario | `stone-600` / `stone-500` | `#57534e` / `#78716c` |
| Texto terciario / metadata | `stone-400` | `#a8a29e` |
| Bordes de tarjetas/inputs | `stone-200` / `stone-300` | `#e7e5e4` / `#d6d3d1` |
| Fondos sutiles (chips, filas hover) | `stone-50` / `stone-100` | `#fafaf9` / `#f5f5f4` |
| Fondo general de la app | — (hardcoded) | `#f6f5f2` |
| Delta positivo (▲) | `emerald-600` texto / `emerald-50` fondo | — |
| Delta negativo (▼) | `rose-600` texto / `rose-50` fondo | — |
| Récord histórico / celebración | `amber-*` (banner + borde translúcido) | — |
| Error / alerta | `rose-700` texto / `rose-50` fondo / `rose-200` borde | — |

**Regla de oro:** el verde/rojo de las variaciones (▲/▼) es **independiente** del rojo de
marca — nunca usar el rojo de marca para indicar "negativo".

Colores de gráficos (Recharts, props `stroke`/`fill`, no clases Tailwind):

```ts
const COLOR_ACTUAL = '#dc2626'                                // serie/año actual: línea sólida gruesa
const COLORES_ANTERIORES = ['#78716c', '#a8a29e', '#d6d3d1']  // series históricas (multi-año), de más a menos reciente
const GRID_STROKE = '#f1f5f9'                                  // grid de fondo de los gráficos
const EJE_STROKE = '#94a3b8'                                   // ejes
```
Convención: la serie/año **actual** siempre en `COLOR_ACTUAL` con línea sólida gruesa
(`strokeWidth={2.5}`) y punto (`dot={{ r: 3 }}`); las series de comparación en gris con
línea más fina (`strokeWidth={1.75}`) y punteada (`strokeDasharray="5 4"`), sin punto.

### 7.3 Tipografía

- Familia: la del sistema — cero fuentes externas.
- Números protagonistas: `text-5xl sm:text-6xl font-bold tabular-nums`.
- Desglose secundario: `text-xl font-bold tabular-nums`.
- Títulos de sección: `text-base font-semibold text-stone-800`.
- Etiquetas de campo / metadata: `text-xs font-medium text-stone-500` (`uppercase
  tracking-wide` sobre fondo de color).
- Cuerpo de texto normal: `text-sm text-stone-600`.
- `tabular-nums` siempre en números que cambian dinámicamente.

### 7.4 Componentes reutilizables

**Tarjeta "hero"** (dato protagonista con degradado de marca):
```tsx
<section className="overflow-hidden rounded-2xl bg-gradient-to-br from-red-600 via-red-600 to-orange-600 text-white shadow-lg shadow-red-900/10">
  <div className="p-6 sm:p-8">
    <p className="text-sm font-medium uppercase tracking-wide text-red-100">Etiqueta</p>
    <h1 className="mt-1 text-lg font-semibold sm:text-xl">Título del periodo</h1>
    <p className="text-5xl font-bold tabular-nums sm:text-6xl">1.234</p>
  </div>
  <div className="grid grid-cols-2 gap-px bg-red-400/30 sm:grid-cols-4">
    <div className="bg-red-700/40 px-4 py-3">…</div>
  </div>
</section>
```

**Tarjeta blanca estándar:**
```tsx
<section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">…</section>
```

**Badge de variación (▲/▼ %)** — `components/DeltaBadge.tsx`:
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

**Botón primario:**
```tsx
<button className="rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
```

**Chip/filtro seleccionable** (pills de navegación entre vistas):
```tsx
<button className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
  activo ? 'bg-red-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
}`}>
```

**Input / select estándar:**
```tsx
<input className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100" />
```

**Selector sobre fondo de color** (dentro del hero):
```tsx
<select className="rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-sm font-medium text-white outline-none backdrop-blur [color-scheme:dark]">
  <option className="text-stone-800">…</option>
</select>
```

**Spinner de carga** — `components/EstadoCarga.tsx`:
```tsx
<div className="h-8 w-8 animate-spin rounded-full border-4 border-stone-200 border-t-red-500" />
```

**Encabezado + navegación** (`components/Layout.tsx`):
```tsx
<header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
  <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
    {/* Logo + wordmark a la izquierda, acciones a la derecha */}
  </div>
  <nav className="mx-auto flex max-w-6xl gap-1 px-4 pb-2">
    {/* mismo patrón de "chip seleccionable" de arriba */}
  </nav>
</header>
<main className="mx-auto max-w-6xl px-4 py-6">…</main>
```
Fondo general de la página: `bg-gradient-to-b from-red-50/60 via-[#faf7f2] to-[#faf7f2]`.

### 7.5 Logo — `components/Logo.tsx`

Archivo real: `frontend/public/logo-ictue.jpg` (círculo rojo, ícono blanco). Tiene fondo
tipo cuadriculado fuera del círculo (transparencia mal exportada a JPG) — se oculta
recortando a círculo por CSS, sin tocar el archivo:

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
Existe también `LogoOCTUE.jpg` (con typo, en la raíz del proyecto) con ícono + texto
"ICTUE" juntos en fondo blanco limpio — disponible si se quiere mejorar el logo, el
usuario declinó usarlo por ahora.

### 7.6 Radios, sombras y espaciado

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
| Grillas responsivas de tarjetas | `grid gap-6 lg:grid-cols-3` |

### 7.7 Contenedor, responsive y tono de la copy

- Ancho máximo de contenido: `max-w-6xl` centrado (`mx-auto`), con `px-4` de margen
  lateral. Login/formularios angostos: `max-w-sm`.
- Mobile-first: clases base para mobile, variantes `sm:`/`lg:` para escritorio.
- Español neutro, tono cercano pero profesional. Mensajes de análisis automático
  (`lib/insights.ts`): frases cortas y concretas, números con separador de miles local
  (`Intl.NumberFormat('es-CL')`), comparaciones explícitas ("X% más/menos que…").
- Estados vacíos/error, breves y sin jerga técnica.

---

## 8. Despliegue (Vercel) — instrucciones y gotchas

### 8.1 Comandos de deploy — dos proyectos, un repo

```bash
# App principal (ya enlazada vía `vercel link`, queda en .vercel/project.json)
cd frontend
npx vercel deploy --prod

# App pública: reapuntar temporalmente, desplegar, restaurar
cp .vercel/project.json .vercel/project.json.bak
cat > .vercel/project.json <<'EOF'
{"projectId":"prj_njOW537iFjB0h6cxBHqvf1PAubSO","orgId":"team_NCXBvSPsEj83bSSglKxhceUY","projectName":"ictue-inicio-publico"}
EOF
VITE_PUBLIC_HOME=true npx vercel deploy --prod --build-env VITE_PUBLIC_HOME=true --env VITE_PUBLIC_HOME=true
mv .vercel/project.json.bak .vercel/project.json
```

Variables de entorno por proyecto (Production + Preview + Development):
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — en ambos proyectos, mismo valor.
- `VITE_PUBLIC_HOME=true` — solo en el proyecto público (se pasa como build-env al
  desplegar, ver arriba, además de estar seteada como env var del proyecto en Vercel).

### 8.2 Patrón multi-entrada (`src/main.tsx`)

`main.tsx` decide qué "app raíz" montar leyendo variables de entorno **de build**
(`import.meta.env`, no runtime):

```tsx
const usarFixture = import.meta.env.VITE_USE_FIXTURE === 'true'
const esVistaPublica = import.meta.env.VITE_PUBLIC_HOME === 'true'

async function elegirRaiz() {
  if (usarFixture) return (await import('./dev/PreviewApp.tsx')).default
  if (esVistaPublica) return (await import('./public/PublicHomeApp.tsx')).default
  return App // producción normal, con login
}
```

| Modo | Env var | Backend | Uso |
|---|---|---|---|
| Producción (admin) | ninguna | Supabase real | Deploy principal, con login |
| Producción (pública) | `VITE_PUBLIC_HOME=true` | Supabase real (RLS pública) | Segundo deploy de Vercel, sin login |
| Demo local | `VITE_USE_FIXTURE=true` | JSON estático en `public/` | Previsualizar UI sin credenciales |

Cada modo tiene su propio `.env.<modo>` y script en `package.json` (`dev`, `dev:demo`,
`dev:public`) + entrada en `.claude/launch.json` para levantarlos con la herramienta de
preview del navegador.

### 8.3 GOTCHA CRÍTICO — verificar el alias tras CADA deploy

`vercel deploy --prod` **no siempre mueve el alias de producción** al nuevo deployment,
aunque el deploy en sí quede "Ready". Pasó de verdad en este proyecto: el alias
`frontend-nine-lake-56.vercel.app` quedó pegado en un deployment de 18 días atrás
mientras varias rondas de cambios se subían correctamente pero nunca se veían en el link
real.

**Regla obligatoria: después de CADA `vercel deploy --prod`, correr explícito:**
```bash
npx vercel alias set <url-del-deployment-nuevo> <dominio-de-produccion>
npx vercel inspect <dominio-de-produccion>   # verificar que el id/url coincide con el deployment recién creado
```
Hacerlo **antes** de darle el cambio por hecho al usuario, en ambos proyectos (aunque
`ictue-inicio-publico` no mostró nunca este problema, conviene verificar igual).

### 8.4 Otros gotchas confirmados

1. **No asumir que `git push` redespliega** — no hay integración de git activa.
   Diagnóstico: `vercel ls` y comparar fecha del último deployment contra el último
   cambio real.
2. **`vercel env add` con nombre `VITE_*` y valor tipo JWT** dispara un aviso "looks like
   a credential" y pide `--type config` explícito (para exponerlo al navegador, correcto
   para anon keys) o `--type secret`. No es opcional pasarlo.
3. **`vercel.json` minimalista** — solo `buildCommand`, `outputDirectory`, y (SPA con
   rutas de cliente) `rewrites` a `index.html`:
   ```json
   { "buildCommand": "npm run build", "outputDirectory": "dist", "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
   Un `vercel.json` viejo con `"env": {"X": "@secreto_inexistente"}` rompe el deploy en
   silencio con "Not authorized".

### 8.5 Crear un proyecto Supabase nuevo desde cero (vía API, sin dashboard)

Requiere un Access Token de https://supabase.com/dashboard/account/tokens.

```bash
# 1. Login CLI
npx supabase login --token <TOKEN>

# 2. Crear organización (si la cuenta no tiene ninguna)
curl -X POST "https://api.supabase.com/v1/organizations" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"name":"NombreOrg"}'

# 3. Crear proyecto
curl -X POST "https://api.supabase.com/v1/projects" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"name":"mi-app","organization_id":"<ORG_ID>","plan":"free","region":"us-east-1","db_pass":"PasswordSegura!"}'

# 4. Obtener API keys
curl "https://api.supabase.com/v1/projects/<REF>/api-keys" -H "Authorization: Bearer <TOKEN>"

# 5. Aplicar schema.sql vía Management API (sin necesitar psql)
SQL=$(cat supabase/schema.sql | python3 -c "import sys, json; print(json.dumps(sys.stdin.read()))")
curl -X POST "https://api.supabase.com/v1/projects/<REF>/database/query" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d "{\"query\": $SQL}"

# 6. Crear usuario de prueba en Auth (con la service_role key, NO el token de management)
curl -X POST "https://<REF>.supabase.co/auth/v1/admin/users" \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" -H "apikey: <SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"email":"user@app.cl","password":"Pass2026!","email_confirm":true,"user_metadata":{"nombre":"Nombre","rol":"admin"}}'
```

---

## 9. Pipeline de datos (Excel → Supabase)

La fuente de verdad de la asistencia son planillas Excel en la raíz del proyecto, que el
usuario sigue editando manualmente. Cuando se actualiza el Excel, hay que re-correr el
pipeline completo:

1. **`python3 scripts/build_seed.py`** → regenera `data/seed.json`. Normaliza áreas
   (`AREA_MAP`), corrige errores de tipeo conocidos en fechas/expositores (diccionarios
   `FECHA_FIX`/`DATETIME_FIX`/`TIPO_FIX`/`EXPOSITOR_NO_ES_PERSONA`/`EXPOSITOR_CANONICO`,
   documentados con el *por qué* de cada corrección). Fuentes leídas: el histórico fijo
   consolidado y las hojas mensuales del archivo del año en curso — **revisar y agregar
   el nombre de la hoja nueva a la lista si el mes actual no está** (fácil de olvidar).
2. **`SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed_supabase.mjs`** →
   sube (upsert) `data/seed.json` a la base real. Idempotente por clave natural
   (`fecha,hora,seccion` en reuniones; `reunion_id,area_id` en asistencia), pero **si un
   registro cambia de fecha/hora/sección entre corridas, el registro viejo NO se borra
   solo** — buscar y limpiar manualmente registros huérfanos:
   ```sql
   select r.id from reuniones r left join asistencia a on a.reunion_id=r.id where a.id is null
   ```
3. (Opcional, solo para previsualizar localmente) **`python3 scripts/build_fixture.py`**
   → regenera `frontend/public/fixture-{filas,areas}.json`, usado por `npm run dev:demo`.
4. Si se tocó código de frontend (no solo datos), desplegar de nuevo (§8.1) — los
   cambios de datos NO requieren redeploy, la app lee directo de Supabase en cada carga.

**Correcciones puntuales sin pasar por el Excel:** para borrar/corregir UNA reunión
específica directo en la base, alcanza con
`delete from reuniones where fecha='YYYY-MM-DD' and hora='HH:MM:SS'` (el cascade se
encarga de `asistencia`) vía Management API — confirmar antes con un `select` qué se va a
borrar, es una acción destructiva sobre datos reales.

**Al auditar datos contradictorios:** buscar el patrón histórico de casos similares antes
de asumir cuál de dos campos es el erróneo (ej.: si el campo "Día" no coincide con el día
de semana real de "Fecha", casi siempre es "Fecha" la que está mal tipeada).

---

## 10. Checklist para replicar en un proyecto nuevo

1. Diseñar el esquema con el patrón catálogo + evento + puente (§2.3), decidiendo desde
   el inicio si habrá vista pública (define las políticas RLS de una vez).
2. Crear proyecto Supabase, aplicar `schema.sql` vía Management API (§8.5), sembrar
   catálogo inicial.
3. Scaffold frontend: Vite + React + TS + Tailwind v4 (`@tailwindcss/vite`, sin
   `tailwind.config.js`).
4. Construir `lib/aggregate.ts` primero (funciones puras), luego `lib/insights.ts`, y
   recién después las páginas.
5. Aplicar la paleta y componentes de la sección 7 consistentemente.
6. Si se necesita vista pública, montar el patrón multi-entrada de `main.tsx` (§8.2)
   desde el principio, no como agregado posterior.
7. Pedir credenciales (Supabase access token, Vercel token) solo cuando se necesiten
   realmente; nunca guardarlas en archivos de memoria/documentación — solo las URLs y
   dónde obtenerlas.
8. Antes de aplicar cambios de esquema a un proyecto Supabase que ya existía, auditar qué
   hay (tablas, filas, cuentas) y confirmar con el usuario qué conservar.
9. Probar login + una escritura + una lectura agregada end-to-end en el navegador (con la
   base real), y limpiar cualquier dato de prueba insertado durante la verificación.
10. Desplegar con `vercel deploy --prod` explícito y **verificar el alias** (§8.3) antes
    de dar el cambio por hecho.

---

## 11. Decisiones de diseño ya probadas (no repetir el ciclo)

El modelo de qué mostrar como "número protagonista" cambió varias veces según feedback
real de uso — partir directo de la versión final:
1. ~~Mostrar el área "principal" de la última reunión~~ →
2. ~~Sumar TODAS las reuniones del día en un solo total~~ →
3. **Final:** mostrar el total de UN instante específico (fecha+hora elegible por el
   usuario), con el desglose por categoría debajo, y el total del día completo como dato
   secundario aparte.

Las comparaciones pasaron de "la ocurrencia comparable más reciente, sin importar cuánto
tiempo pasó" a **rangos explícitos y literales** ("la semana pasada exacta", "el mismo
mes año anterior") — mostrar "sin datos" es preferible a mostrar una variación calculada
contra algo que no es realmente comparable.

Los cuadros "histórico por año/mes" se diseñaron primero reutilizando la lógica de
"corte a la fecha" de las tarjetas de Acumulado, y tuvieron que separarse en funciones
propias sin truncar (§5.5) porque mostraban años ya terminados con datos parciales —
señal de que "comparar de forma justa" y "listar el histórico real" son necesidades
distintas, aunque ambas usen "total por año" como input.
