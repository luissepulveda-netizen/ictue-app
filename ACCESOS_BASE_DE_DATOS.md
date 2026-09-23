# Accesos y arquitectura para construir una app nueva sobre la misma base de datos

Este documento tiene lo necesario para construir **otra aplicación** (distinta de
"Asistencia ICTUE") que lea y/o escriba en la **misma base de datos Supabase**. Pensado
para pegarlo como contexto en un proyecto nuevo.

> ⚠️ **Qué SÍ y qué NO contiene este archivo**
> - ✅ Incluye la URL del proyecto y la **anon key** de Supabase. Son seguras de tener en
>   un archivo: viajan públicas dentro de cualquier app ya desplegada (cualquiera puede
>   verlas abriendo las herramientas de desarrollador del navegador en
>   https://frontend-nine-lake-56.vercel.app). La seguridad real la da **RLS** (las
>   políticas de la base de datos), no el secreto de esta clave.
> - ❌ **No** incluye la *service_role key* de Supabase ni ningún token de Vercel. Esas sí
>   son credenciales de control total (la service_role salta todas las reglas de
>   seguridad; el token de Vercel controla la cuenta completa) y no deben quedar guardadas
>   en un archivo de texto. Si un script puntual las necesita, pídemelas en el chat en el
>   momento — se usan y no se guardan.

## 1. Conexión a Supabase

```
URL del proyecto:   https://hgdnqesttbhanbpxzfzm.supabase.co
Proyecto (ref):     hgdnqesttbhanbpxzfzm
Organización:       ICTUE
Anon key (pública): eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhnZG5xZXN0dGJoYW5icHh6ZnptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NTY4MzEsImV4cCI6MjEwMjAzMjgzMX0.aQf5pzPHqLGetHYFJu1jFI6c0rsOyEB3AZf7uuztJqI
```

Cliente en el frontend nuevo (idéntico patrón al proyecto actual):

```ts
// src/supabaseClient.ts
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
```

`.env.local` de la app nueva:
```
VITE_SUPABASE_URL=https://hgdnqesttbhanbpxzfzm.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhnZG5xZXN0dGJoYW5icHh6ZnptIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0NTY4MzEsImV4cCI6MjEwMjAzMjgzMX0.aQf5pzPHqLGetHYFJu1jFI6c0rsOyEB3AZf7uuztJqI
```

## 2. Esquema de la base de datos (ya existente — no volver a crearlo)

Tablas en `public`:

| Tabla | Descripción | Columnas clave |
|---|---|---|
| `areas_servicio` | Catálogo de áreas (Culto, UNT Kids, UNT Teens, UNT Jóvenes, UNT Plus, Mujeres, Hombres, Urbano & Influencers, Vigilia, Kairos) | `id uuid`, `nombre text unique`, `color text`, `orden int`, `activo bool`, `es_principal bool` |
| `reuniones` | Un evento = fecha+hora+sección | `id uuid`, `fecha date`, `hora time`, `seccion smallint`, `expositor text`, `observaciones text`, `created_by uuid` — `unique(fecha,hora,seccion)` |
| `asistencia` | Cruce reunión × área (la medición) | `id uuid`, `reunion_id uuid → reuniones`, `area_id uuid → areas_servicio`, `cantidad int` (puede ser `null`), `observaciones text` — `unique(reunion_id,area_id)` |
| `perfiles` | Datos extra de cada usuario de Auth | `id uuid → auth.users`, `nombre text`, `rol text` |

Vista de lectura plana (recomendada para el frontend, evita hacer joins a mano):

```sql
select * from v_asistencia
-- columnas: asistencia_id, reunion_id, fecha, dia_semana_num, anio, mes, semana_iso,
-- hora, seccion, expositor, reunion_observaciones, area_id, area_nombre, area_color,
-- area_orden, es_principal, cantidad, asistencia_observaciones, updated_at
```

El esquema completo (para referencia, **no ejecutar de nuevo** — ya está aplicado) está en
`supabase/schema.sql` de este proyecto.

### Políticas de seguridad (RLS) ya activas

- **Lectura (`select`): pública**, sin necesidad de login, en `areas_servicio`,
  `reuniones` y `asistencia` (`using (true)`). Cualquier app —incluso sin autenticar
  usuarios— puede leer todo con la anon key de arriba.
- **Escritura (`insert`/`update`/`delete`): requiere sesión autenticada** de Supabase Auth
  (`auth.role() = 'authenticated'`). Para que la app nueva pueda escribir, sus usuarios
  deben iniciar sesión con `supabase.auth.signInWithPassword({ email, password })` usando
  una cuenta real de este mismo proyecto de Auth.

## 3. Cuentas de usuario disponibles

Ya existen cuentas en este proyecto de Supabase Auth (compartido). Si la app nueva la va a
usar el mismo equipo, pueden reutilizar su cuenta actual
(`lsepulveda@alaya.cl` u otras ya creadas). Si es para otro equipo/uso distinto, dime los
correos y te creo cuentas nuevas — eso sí requiere que yo use la service_role key en el
momento (no se las paso a ti, las uso yo directamente contra la API de Supabase).

## 4. Despliegue (Vercel)

La app nueva **no necesita ningún token compartido** — se despliega como **su propio
proyecto de Vercel**, independiente, con estas 2 variables de entorno apuntando a la
misma base de datos:

```
VITE_SUPABASE_URL=https://hgdnqesttbhanbpxzfzm.supabase.co
VITE_SUPABASE_ANON_KEY=<la misma anon key de la sección 1>
```

`vercel.json` mínimo (mismo patrón que este proyecto):
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Si quieres que la app nueva quede en la misma cuenta/equipo de Vercel que esta
(`luissepulveda-9005s-projects`), dímelo cuando llegue el momento de desplegar y lo hago yo
con el token — no hace falta que ese token quede documentado acá.

## 5. Para más detalle de arquitectura, diseño y patrones de código

Ver **`ESPECIFICACION_TECNICA.md`** (mismo directorio) — ahí está el detalle de modelo de
datos genérico, patrones de agregación/comparación temporal, sistema de diseño, y
checklist paso a paso para levantar el proyecto nuevo.
