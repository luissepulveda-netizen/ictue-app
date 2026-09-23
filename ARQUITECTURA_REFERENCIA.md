# Arquitectura de referencia: App simple con Frontend + Supabase

Este documento resume la arquitectura implementada para **ICTUE** (sistema de gestión de asistencia de iglesia), pensada como plantilla para construir otras apps similares: pequeñas, con login, CRUD simple y algunas estadísticas, sin necesidad de servidor backend propio.

## Stack final

- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Backend/BD/Auth:** Supabase (Postgres + Auth + RLS + funciones RPC) — plan gratuito
- **Hosting frontend:** Vercel
- **Gráficos:** Recharts
- **Sin servidor Express/Node propio** — el frontend habla directo con Supabase vía `@supabase/supabase-js`

## Por qué esta arquitectura (decisión clave)

Empezamos con un backend Express + PostgreSQL desplegado en Railway. Se migró a Supabase porque:
- Railway **no es gratis indefinidamente**: da un crédito de prueba (~$5) que se agota y luego cobra.
- Supabase tiene **plan gratuito real** para apps pequeñas.
- Para apps simples (login + CRUD + agregaciones), Supabase elimina la necesidad de mantener un backend custom: Auth, API REST/RPC y base de datos vienen incluidos.

**Regla general para decidir:** si la app es CRUD + auth + reportes simples → Supabase directo desde el frontend. Si hay lógica de negocio compleja, integraciones con terceros que requieren secretos, o procesamiento pesado → sí conviene un backend propio (ahí Railway/Render tienen sentido, pero recordar que no son gratis a largo plazo).

## Estructura del proyecto

```
app-name/
├── frontend/
│   ├── src/
│   │   ├── supabaseClient.ts       # cliente único de Supabase
│   │   ├── App.tsx                 # maneja sesión (onAuthStateChange)
│   │   ├── pages/
│   │   │   ├── Login.tsx           # supabase.auth.signInWithPassword
│   │   │   └── Dashboard.tsx
│   │   └── components/
│   │       ├── RegistroX.tsx       # supabase.from('tabla').insert()
│   │       └── GraficoX.tsx        # supabase.rpc('funcion_stats')
│   ├── vercel.json                 # SOLO buildCommand + outputDirectory, nada más
│   └── package.json
└── supabase/
    └── schema.sql                  # tablas, RLS, triggers, funciones RPC
```

## Patrón de esquema Supabase (schema.sql)

Componentes estándar a replicar:

1. **Tabla de perfil** enlazada a `auth.users` (Supabase Auth ya maneja email/password; solo guardamos datos extra como nombre/rol):
```sql
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  rol text not null default 'usuario',
  created_at timestamptz default now()
);
```

2. **Trigger automático** que crea el perfil cuando se registra un usuario en Auth:
```sql
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.perfiles (id, nombre, rol)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', new.email), coalesce(new.raw_user_meta_data->>'rol', 'usuario'));
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
```

3. **RLS (Row Level Security) obligatorio** en todas las tablas de negocio:
```sql
alter table public.mi_tabla enable row level security;
create policy "select_auth" on public.mi_tabla for select using (auth.role() = 'authenticated');
create policy "insert_auth" on public.mi_tabla for insert with check (auth.role() = 'authenticated');
```

4. **Estadísticas/agregaciones como funciones RPC** (no se pueden hacer bien con el query builder del cliente cuando hay GROUP BY/AVG/joins):
```sql
create or replace function public.mi_estadistica(p_param text)
returns table(campo text, promedio numeric)
language sql security definer as $$
  select columna, round(avg(valor)) as promedio
  from public.tabla
  where filtro = p_param
  group by columna;
$$;
```
Se llaman desde el frontend con `supabase.rpc('mi_estadistica', { p_param: 'valor' })`.

## Patrón de frontend

**Cliente único** (`src/supabaseClient.ts`):
```ts
import { createClient } from '@supabase/supabase-js'
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
```

**Sesión en App.tsx** (evitar leer localStorage manualmente — usar la API de sesión de Supabase):
```tsx
useEffect(() => {
  supabase.auth.getSession().then(({ data: { session } }) => setSession(session))
  const { data: listener } = supabase.auth.onAuthStateChange((_e, session) => setSession(session))
  return () => listener.subscription.unsubscribe()
}, [])
```

**Login:**
```ts
const { error } = await supabase.auth.signInWithPassword({ email, password })
```

**Insertar datos:**
```ts
const { data: session } = await supabase.auth.getSession()
await supabase.from('tabla').insert({ campo: valor, registrado_por: session.session?.user.id })
```

**Leer estadísticas:**
```ts
const { data, error } = await supabase.rpc('mi_estadistica', { p_param: 'Culto' })
```

## Proceso de creación del proyecto Supabase (vía API, sin dashboard)

Requiere un **Access Token** de https://supabase.com/dashboard/account/tokens (pedirlo al usuario, igual que un token de Railway/Vercel).

```bash
# 1. Login CLI
npx supabase login --token <TOKEN>

# 2. Crear organización (si la cuenta no tiene ninguna)
curl -X POST "https://api.supabase.com/v1/organizations" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"name":"NombreOrg"}'
# devuelve organization_id

# 3. Crear proyecto
curl -X POST "https://api.supabase.com/v1/projects" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d '{"name":"mi-app","organization_id":"<ORG_ID>","plan":"free","region":"us-east-1","db_pass":"PasswordSegura!"}'
# devuelve project ref (ej: hgdnqesttbhanbpxzfzm)

# 4. Obtener API keys
curl "https://api.supabase.com/v1/projects/<REF>/api-keys" \
  -H "Authorization: Bearer <TOKEN>"
# usar la key "anon" (legacy JWT) para VITE_SUPABASE_ANON_KEY
# la URL del proyecto es: https://<REF>.supabase.co

# 5. Aplicar schema.sql vía Management API (sin necesitar psql)
SQL=$(cat supabase/schema.sql | python3 -c "import sys, json; print(json.dumps(sys.stdin.read()))")
curl -X POST "https://api.supabase.com/v1/projects/<REF>/database/query" \
  -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
  -d "{\"query\": $SQL}"

# 6. Crear usuario de prueba directo en Auth (usando la service_role key, NO el token de management)
curl -X POST "https://<REF>.supabase.co/auth/v1/admin/users" \
  -H "Authorization: Bearer <SERVICE_ROLE_KEY>" -H "apikey: <SERVICE_ROLE_KEY>" \
  -H "Content-Type: application/json" \
  -d '{"email":"user@app.cl","password":"Pass2026!","email_confirm":true,"user_metadata":{"nombre":"Nombre","rol":"admin"}}'
```

## Proceso de deploy a Vercel — GOTCHA IMPORTANTE

**Problema real que ocurrió y costó mucho tiempo:** el proyecto de Vercel estaba enlazado localmente (`.vercel/project.json`) pero **sin integración activa con GitHub**. Hacer `git push` no disparaba ningún deploy nuevo — Vercel seguía sirviendo un build de hace horas sin importar cuántos commits se hicieran. Esto pareció (erróneamente) un bug de React durante mucho tiempo.

**Diagnóstico correcto:** correr `vercel ls` y comparar la fecha del último deployment contra la hora actual. Si el deployment más reciente es mucho más viejo que el último commit, la integración de git no está disparando deploys.

**Solución que funciona:** desplegar siempre directo con la CLI después de cada cambio, no depender de git push:
```bash
cd frontend
npx vercel deploy --prod
```

**Segundo gotcha:** un `vercel.json` viejo con `"env": {"VITE_API_URL": "@nombre_secreto"}` (referenciando un Secret de Vercel que no existe) **rompe el deploy silenciosamente** con mensajes de error confusos ("Not authorized"). Mantener `vercel.json` minimalista:
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist"
}
```
Las variables de entorno (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) se configuran vía dashboard de Vercel (Project Settings → Environments → Environment Variables) o CLI:
```bash
echo "valor" | npx vercel env add VITE_SUPABASE_URL production
```

## Checklist para replicar en una app nueva

1. Crear estructura frontend con Vite + React + TS + Tailwind
2. Diseñar `supabase/schema.sql`: tabla `perfiles`, tablas de negocio, RLS, trigger de nuevo usuario, funciones RPC para cualquier estadística agregada
3. Pedir Access Token de Supabase al usuario, crear org + proyecto + aplicar schema vía API (pasos arriba)
4. Crear usuario(s) de prueba vía Auth admin API
5. `frontend/src/supabaseClient.ts` + reescribir Login/Dashboard/componentes para usar `supabase.auth.*`, `supabase.from().*`, `supabase.rpc()`
6. `vercel.json` minimalista (solo buildCommand/outputDirectory)
7. Pedir cuenta/token de Vercel, `vercel login`, `vercel env add` para las 2 variables `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`
8. Desplegar con `vercel deploy --prod` (repetir este comando tras cada cambio — NO asumir que git push redeploya)
9. Probar login + una escritura + una lectura agregada end-to-end en el navegador, y verificar directo en Supabase vía Management API que los datos quedaron guardados

## Errores a NO repetir

- No asumir que Railway es gratis a largo plazo — avisar al usuario del costo antes de usarlo si la app podría hacerse sin backend propio
- No confiar en que Vercel redespliega solo con `git push` sin verificar antes que la integración esté realmente conectada
- No dejar archivos `vercel.json` con referencias a Secrets/env vars que no se han creado
- Verificar siempre con curl/API directamente contra la base de datos, no solo confiar en lo que se ve en el navegador, para confirmar que los datos persisten de verdad
