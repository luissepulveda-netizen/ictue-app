# Especificación técnica y de diseño — Asistencia ICTUE

> Documento de referencia reutilizable, escrito a partir de un proyecto ya construido y en
> producción: una app de estadística de asistencia para una iglesia. Sirve como plantilla
> para proyectos con forma similar: **capturar datos periódicos categorizados (fecha +
> horario + categoría), y mostrar comparativos temporales justos** (semana anterior, mismo
> mes años anteriores, año a la fecha), con un panel interno (login) y opcionalmente una
> vista pública de solo lectura.

## 1. Resumen del proyecto

- **Qué hace:** registra la asistencia de reuniones (cultos, ministerios de niños/jóvenes,
  eventos especiales) por fecha+hora, desglosada por área de servicio; muestra un panel
  con la última reunión ingresada, comparativos justos contra periodos anteriores, y
  tendencias multi-año.
- **Quién lo usa:** un equipo pequeño y de confianza (pastores/administradores) para
  ingresar datos; opcionalmente cualquier persona externa para solo consultar el panel de
  Inicio y estadísticas (sin login).
- **Tamaño:** app pequeña (CRUD + agregaciones), sin lógica de negocio pesada ni
  integraciones de terceros que requieran secretos del lado servidor.

## 2. Stack tecnológico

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

## 3. Arquitectura general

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

**Patrón clave: un solo repo, dos deployments de Vercel, diferenciados por variables de
entorno de build**, no por dos repos separados. Ver sección 8.

## 4. Modelo de datos (patrón "catálogo + evento + puente")

Este patrón es el corazón reutilizable para cualquier app de "registrar algo que ocurre en
una fecha/hora, categorizado por tipo":

```sql
-- 1. Catálogo de categorías (áreas de servicio, tipos de producto, canales, etc.)
create table categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  color text not null default '#6366f1',   -- para gráficos
  orden int not null default 0,             -- orden de despliegue en UI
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
categorías pueden coexistir en el mismo evento (ej. Culto + Kids + Teens al mismo tiempo).
La tabla puente permite `cantidad = null` (evento existe pero sin ese dato aún) vs. "no
aplica" (no hay fila), lo cual es información real y se usa en la UI.

**Vista plana para el frontend** (evita que el cliente arme joins a mano):

```sql
create or replace view v_medicion_completa as
select
  m.id as medicion_id, e.id as evento_id,
  e.fecha, extract(isodow from e.fecha)::int as dia_semana_num,
  extract(year from e.fecha)::int as anio, extract(month from e.fecha)::int as mes,
  extract(week from e.fecha)::int as semana_iso,
  e.hora, e.seccion, e.responsable, e.observaciones as evento_observaciones,
  c.id as categoria_id, c.nombre as categoria_nombre, c.color, c.orden, c.es_principal,
  m.cantidad, m.observaciones as medicion_observaciones, m.updated_at
from mediciones m
join eventos e on e.id = m.evento_id
join categorias c on c.id = m.categoria_id;

alter view v_medicion_completa set (security_invoker = true); -- hereda RLS de las tablas base
```

### RLS: dos perfiles de acceso desde el arranque

```sql
alter table categorias enable row level security;
alter table eventos enable row level security;
alter table mediciones enable row level security;

-- Lectura pública (anon incluido) — habilita una vista pública sin login.
create policy "categorias_select_public" on categorias for select using (true);
create policy "eventos_select_public" on eventos for select using (true);
create policy "mediciones_select_public" on mediciones for select using (true);

-- Escritura solo para el equipo autenticado.
create policy "eventos_insert_auth" on eventos for insert with check (auth.role() = 'authenticated');
create policy "eventos_update_auth" on eventos for update using (auth.role() = 'authenticated');
create policy "eventos_delete_auth" on eventos for delete using (auth.role() = 'authenticated');
-- (mismo patrón insert/update/delete para mediciones y categorias)
```

Decidir **desde el diseño inicial** si habrá vista pública de solo lectura evita tener que
migrar políticas después. Si nunca habrá vista pública, cambiar `using (true)` por
`using (auth.role() = 'authenticated')` en las políticas de select.

## 5. Estructura de carpetas del frontend

```
frontend/
├── src/
│   ├── supabaseClient.ts        # cliente único de Supabase (URL + anon key desde env)
│   ├── types.ts                 # tipos de las filas planas que vienen de la vista SQL
│   ├── main.tsx                 # elige qué "app raíz" montar según env vars (ver §8)
│   ├── App.tsx                  # app real: maneja sesión + rutas privadas
│   ├── context/
│   │   ├── AuthContext.tsx      # sesión de Supabase Auth (onAuthStateChange)
│   │   └── DataContext.tsx      # carga TODA la data una vez (paginada) y la cachea
│   ├── lib/
│   │   ├── aggregate.ts         # TODA la lógica de agregación/comparación (puro TS, sin JSX)
│   │   ├── insights.ts          # genera frases de análisis en español a partir de aggregate.ts
│   │   └── format.ts            # formateo de números/fechas (locale es-CL)
│   ├── components/              # UI reutilizable (Layout, badges, spinners, logo)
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
desacopladas de React. Esto permite:
- Testear/depurar la lógica con un script de Node suelto, sin levantar la UI.
- Reusar la misma función en el dashboard, en la vista "Explorar" y en la app pública.
- Que los componentes React sean casi solo JSX + `useMemo` llamando a estas funciones.

## 6. Patrones de agregación y comparación temporal (lo más reutilizable del proyecto)

Estos son los problemas genéricos que casi cualquier dashboard de series temporales
categorizadas necesita resolver, con la solución ya probada:

### 6.1 "Instante" vs. "día completo"
Cuando puede haber más de un evento el mismo día (ej. culto de mañana y de tarde), separar
dos conceptos:
- **Instante** = un evento específico (fecha+hora exacta), sumando sus categorías.
- **Total del día** = suma de todos los instantes de ese día.
Mostrar el instante como protagonista (número grande) y el total del día como dato de
contexto (más chico), dejando elegir CUÁL instante ver con un selector.

### 6.2 Comparación "vs. periodo anterior" — comparar cosas comparables
Nunca comparar un instante contra "el registro anterior cronológicamente" a secas: si los
eventos no son semanales estrictos (hay excepciones, eventos especiales), eso mezcla
magnitudes muy distintas y da variaciones sin sentido (ej. +900%). Definir explícitamente
la ventana de comparación que el usuario espera:
- "vs. semana pasada" = **exactamente** fecha-7-días a la misma hora. Si esa fecha no
  tiene datos, mostrar "sin datos", **no** buscar más atrás.
- "vs. mismo periodo año anterior" = acumulado del mes en curso (desde el día 1 hasta la
  fecha de referencia) contra el mismo mes del año anterior, **truncado a la misma
  cantidad de eventos** (no de días) — ver 6.3.

### 6.3 Truncar por cantidad de eventos, no por fecha, al comparar meses en curso
Si el mes actual está a medias (ej. van 4 reuniones de las ~13 que tendrá el mes), un mes
completo de un año anterior siempre "gana" de forma artificial. Solución: contar cuántos
eventos-con-dato lleva el mes en curso, y tomar **esa misma cantidad** de los primeros
eventos del mes comparado (actual año-1, u otros años), sea cual sea la fecha en la que
caigan. Función: `totalMesTruncado(datos, categoría, año, mes, límite)`. Para meses ya
terminados (no el mes en curso), no truncar — usar el total completo.

### 6.4 "Año a la fecha" (year-to-date) para comparativos anuales
Para el total por año, cortar cada año pasado en el mismo día+mes que hoy (no año
completo), así el año en curso no se ve artificialmente pequeño al lado de años
completos. Guardar/loggear la fecha de corte usada, para que quede claro en la UI.

### 6.5 Series multi-año, no solo "año vs año-1"
Cuando hay 3+ años de histórico, mostrar **todas** las curvas/barras de una vez (una
`<Line>` por año, con el año más reciente resaltado en el color de marca y los anteriores
en tonos neutros con línea punteada) en vez de forzar al usuario a elegir un solo año de
comparación. TypeScript: usar un tipo con índice dinámico por año,
`{ mes: number; nombreMes: string } & Record<string, number | string | boolean | null>`,
para poder construir filas `{ mes, nombreMes, '2023': …, '2024': …, '2025': … }` que
Recharts consume directo.

### 6.6 Métricas por "actor" (expositor, vendedor, canal) con ventana móvil
Para rankings tipo "promedio por expositor/vendedor", usar una ventana móvil de N días
terminando en la fecha que el usuario esté viendo (no un año calendario fijo), y exigir un
mínimo de apariciones para evitar que una sola vez del actor distorsione el promedio.
Mostrar siempre 3 números juntos: cantidad de eventos, total acumulado, y promedio —
el promedio solo no permite juzgar si es representativo.

## 7. Sistema de diseño (UI)

- **Paleta:** un color de marca fuerte (en este proyecto, rojo `#dc2626`/`#ea3323`) para
  acciones y el elemento "actual/protagonista" en gráficos; tonos neutros cálidos
  (`stone-*` de Tailwind, no `slate-*` que es frío/azulado) para texto y bordes; verde
  esmeralda / rojo-rosado para deltas positivos/negativos (independiente del color de
  marca, para no generar ambigüedad visual).
- **Jerarquía tipográfica del dashboard:** número protagonista en `text-5xl`/`text-6xl`
  bold tabular-nums; desglose secundario en `text-xl`; contexto terciario en `text-xs`.
- **Tarjeta "hero"** con gradiente de marca (`bg-gradient-to-br from-{marca}-600 …`),
  selector de periodo integrado arriba a la derecha, badges de variación (▲/▼ + %) justo
  debajo del número grande.
- **Gráficos (Recharts):** grid punteado suave (`#f1f5f9`), ejes en gris neutro, tooltip
  formateado con separador de miles local, año/serie actual con línea sólida gruesa +
  punto, series de comparación con línea más fina punteada y color apagado.
- **Selector de periodo:** un `<select>` nativo con **solo** las fechas/instantes que
  tienen datos reales (no un date-picker libre) — evita que el usuario caiga en un hueco
  sin datos y simplifica muchísimo la lógica de "fecha válida".
- **Logo con imagen real potencialmente con fondo mal exportado:** si un logo llega como
  JPG con checkerboard de transparencia mal guardada, y la figura es un círculo inscrito
  en el lienzo cuadrado, `className="rounded-full object-cover"` en un `<img>` recorta las
  esquinas problemáticas sin necesidad de editar el archivo.

## 8. Tres modos de build desde un mismo código (patrón multi-entrada)

`src/main.tsx` decide qué "app raíz" montar leyendo variables de entorno **de build**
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
| Demo local | `VITE_USE_FIXTURE=true` | JSON estático en `public/` | Previsualizar UI sin credenciales, con datos de ejemplo reales |

Cada modo tiene su propio `.env.<modo>` y script en `package.json`
(`dev`, `dev:demo`, `dev:public`) + entrada en `.claude/launch.json` para poder
levantarlos con la herramienta de preview del navegador.

**Por qué no dos repos:** mantener un solo código fuente evita que un fix aplicado a una
copia se olvide en la otra. El costo es tener que re-apuntar `.vercel/project.json` al
desplegar la segunda app (ver §9) — asumible para 2 deployments; con 3+ convendría
`vercel --scope`/`--project` explícito por variable de entorno en vez de tocar el archivo.

## 9. Despliegue a Vercel — dos proyectos, un repo

```bash
# App principal (ya enlazada vía `vercel link` una vez, queda en .vercel/project.json)
cd frontend
npx vercel deploy --prod

# App pública: reapuntar temporalmente, desplegar, restaurar
cp .vercel/project.json /tmp/backup.json
echo '{"projectId":"prj_XXXX","orgId":"team_YYYY","projectName":"app-publica"}' > .vercel/project.json
npx vercel deploy --prod
cp /tmp/backup.json .vercel/project.json
```

Variables de entorno por proyecto (Production + Preview + Development, las 3 —
`vercel env add NOMBRE <entorno> --type config --value "..." --yes`):
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — en ambos proyectos, mismo valor.
- `VITE_PUBLIC_HOME=true` — solo en el proyecto público.

**Gotchas ya confirmados en este proyecto (no repetir):**
1. **No asumir que `git push` redespliega.** Sin integración de git activa, Vercel sigue
   sirviendo el build viejo sin avisar. Diagnóstico: `vercel ls` y comparar fecha del
   último deployment contra el último commit/cambio real. Solución: desplegar siempre con
   `vercel deploy --prod` explícito tras cada cambio.
2. **`vercel env add` con nombre `VITE_*` y valor tipo JWT** dispara un aviso
   "looks like a credential" y pide `--type config` explícito (para exponerlo al
   navegador, que es lo correcto para anon keys) o `--type secret` (si de verdad debe
   quedar oculto). No es opcional pasarlo — sin el flag, el comando falla.
3. **`vercel.json` minimalista** — solo `buildCommand`, `outputDirectory`, y (si es SPA
   con rutas de cliente) `rewrites` a `index.html`. Un `vercel.json` viejo con
   `"env": {"X": "@secreto_inexistente"}` rompe el deploy en silencio con "Not authorized".
4. **`upsert` con clave natural no borra filas huérfanas.** Si una re-importación de datos
   cambia la clave natural de un registro (ej. se corrige una fecha), el registro viejo
   queda huérfano — buscarlo explícitamente
   (`select … from hijos h left join padres p on … where p.id is null`) y limpiarlo.

## 10. Pipeline de importación de datos externos (Excel → BD)

Cuando la fuente de verdad sigue siendo un Excel que el usuario edita a mano:

1. **Script de normalización** (`scripts/build_seed.py`): lee las hojas fuente, corrige
   errores de tipeo conocidos (diccionarios explícitos `FECHA_FIX`, `TIPO_FIX`,
   `NOMBRE_CANONICO`, documentados con el *por qué* de cada corrección, no solo el qué),
   escribe un `data/seed.json` intermedio versionable y legible por humanos.
2. **Script de carga** (`scripts/seed_supabase.mjs`, Node con `fetch` nativo): sube el
   JSON a Supabase vía REST con `Prefer: resolution=merge-duplicates` (upsert) y
   `on_conflict` en la clave natural, en lotes (200-500 filas) para no exceder límites de
   payload.
3. **Script de fixture** (`scripts/build_fixture.py`): mismo JSON intermedio, transformado
   a la forma que espera `FixtureDataProvider.tsx` — así el modo demo local usa datos
   reales (anonimizables si hiciera falta) sin tocar producción.
4. Antes de dar por buena una corrección de datos "porque no cuadra con X", **buscar el
   patrón histórico** de casos similares (ej. "¿todos los eventos de este tipo caen
   siempre el mismo día de la semana?") en vez de asumir cuál de los dos campos
   contradictorios es el erróneo.

## 11. Checklist para replicar en un proyecto nuevo

1. Diseñar el esquema con el patrón catálogo + evento + puente (§4), decidiendo desde el
   inicio si habrá vista pública (define las políticas RLS de una vez).
2. Crear proyecto Supabase, aplicar `schema.sql` vía Management API, sembrar catálogo
   inicial.
3. Scaffold frontend: Vite + React + TS + Tailwind v4 (`@tailwindcss/vite`, sin
   `tailwind.config.js` necesario).
4. Construir `lib/aggregate.ts` primero (funciones puras), luego `lib/insights.ts`
   (frases en lenguaje natural a partir de esas funciones), y recién después las páginas.
5. Definir la paleta de marca y aplicarla consistentemente (evitar mezclar familias de
   grises fría/cálida).
6. Si se necesita vista pública, montar el patrón multi-entrada de `main.tsx` (§8) desde
   el principio, no como agregado posterior.
7. Pedir credenciales (Supabase access token, Vercel token) solo cuando se necesiten
   realmente; nunca guardarlas en archivos de memoria/documentación — solo las URLs y
   dónde obtenerlas.
8. Antes de aplicar cambios de esquema a un proyecto Supabase que ya existía, **auditar
   qué hay** (tablas, filas, cuentas) y confirmar con el usuario qué conservar — nunca
   asumir que está vacío.
9. Probar login + una escritura + una lectura agregada end-to-end en el navegador (con la
   base real), y limpiar cualquier dato de prueba insertado durante la verificación.
10. Desplegar con `vercel deploy --prod` explícito y verificar en el navegador (no solo
    confiar en el código de salida del comando).

## 12. Decisiones que se revirtieron o refinaron (para no repetir el ciclo)

Durante el desarrollo, el modelo de qué mostrar como "número protagonista" cambió varias
veces según feedback real de uso — vale la pena partir directamente de la versión final:
1. ~~Mostrar el área "principal" de la última reunión~~ →
2. ~~Sumar TODAS las reuniones del día en un solo total~~ →
3. **Final:** mostrar el total de UN instante específico (fecha+hora elegible por el
   usuario), con el desglose por categoría debajo, y el total del día completo como dato
   secundario aparte.

Y las comparaciones pasaron de "la ocurrencia comparable más reciente, sin importar cuánto
tiempo pasó" a **rangos explícitos y literales** ("la semana pasada exacta", "el mismo
mes año anterior") — mostrar "sin datos" es preferible a mostrar una variación calculada
contra algo que no es realmente comparable.
