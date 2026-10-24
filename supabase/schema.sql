-- ICTUE · Estadística de Asistencia
-- Esquema Postgres para Supabase

create extension if not exists pgcrypto;

-- ============================================================
-- 1. Perfiles (usuarios de la app: pastores / administradores)
-- ============================================================
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  rol text not null default 'pastor', -- 'super_admin' | 'admin' | 'pastor' | 'lider'
  -- Qué secciones de la app puede ver/usar este usuario además de Inicio (que es
  -- siempre visible). Solo el super_admin puede editar esto (ver Edge Function
  -- supabase/functions/admin-usuarios). 'super_admin' ignora `permisos` — siempre ve todo.
  permisos jsonb not null default '{"ingresar": true, "explorar": true}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.perfiles (id, nombre, rol)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', new.email),
    coalesce(new.raw_user_meta_data->>'rol', 'pastor')
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- 2. Áreas de servicio (catálogo: Culto, UNT Kids, Mujeres, etc.)
-- ============================================================
create table if not exists public.areas_servicio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  color text not null default '#6366f1',
  orden int not null default 0,
  activo boolean not null default true,
  es_principal boolean not null default false, -- "Culto" = congregación principal
  created_at timestamptz not null default now()
);

-- ============================================================
-- 3. Reuniones (un evento = fecha + hora + sección del día)
-- ============================================================
create table if not exists public.reuniones (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  hora time not null,
  seccion smallint not null default 1,
  expositor text,
  observaciones text,
  created_by uuid references public.perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fecha, hora, seccion)
);

-- ============================================================
-- 4. Asistencia (conteo por reunión x área de servicio)
-- ============================================================
create table if not exists public.asistencia (
  id uuid primary key default gen_random_uuid(),
  reunion_id uuid not null references public.reuniones(id) on delete cascade,
  area_id uuid not null references public.areas_servicio(id),
  cantidad int check (cantidad is null or cantidad >= 0),
  observaciones text,
  created_by uuid references public.perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reunion_id, area_id)
);

create index if not exists idx_reuniones_fecha on public.reuniones (fecha desc);
create index if not exists idx_asistencia_area on public.asistencia (area_id);
create index if not exists idx_asistencia_reunion on public.asistencia (reunion_id);

-- ============================================================
-- 5. updated_at automático
-- ============================================================
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_reuniones_updated on public.reuniones;
create trigger trg_reuniones_updated before update on public.reuniones
  for each row execute procedure public.set_updated_at();

drop trigger if exists trg_asistencia_updated on public.asistencia;
create trigger trg_asistencia_updated before update on public.asistencia
  for each row execute procedure public.set_updated_at();

-- ============================================================
-- 6. Vista plana para el frontend (una fila = reunión x área)
-- ============================================================
create or replace view public.v_asistencia as
select
  a.id as asistencia_id,
  r.id as reunion_id,
  r.fecha,
  extract(isodow from r.fecha)::int as dia_semana_num, -- 1=lunes .. 7=domingo
  extract(year from r.fecha)::int as anio,
  extract(month from r.fecha)::int as mes,
  extract(week from r.fecha)::int as semana_iso,
  r.hora,
  r.seccion,
  r.expositor,
  r.observaciones as reunion_observaciones,
  ar.id as area_id,
  ar.nombre as area_nombre,
  ar.color as area_color,
  ar.orden as area_orden,
  ar.es_principal,
  a.cantidad,
  a.observaciones as asistencia_observaciones,
  a.updated_at
from public.asistencia a
join public.reuniones r on r.id = a.reunion_id
join public.areas_servicio ar on ar.id = a.area_id;

-- ============================================================
-- 7. RLS — equipo interno autenticado (pastores/admin)
-- ============================================================
alter table public.perfiles enable row level security;
alter table public.areas_servicio enable row level security;
alter table public.reuniones enable row level security;
alter table public.asistencia enable row level security;

create policy "perfiles_select_auth" on public.perfiles for select using (auth.role() = 'authenticated');
create policy "perfiles_update_self" on public.perfiles for update using (auth.uid() = id);

-- Lectura pública (anon incluido): permite un panel de "Inicio" sin login.
-- La escritura (insert/update/delete) sigue exigiendo sesión autenticada.
create policy "areas_select_public" on public.areas_servicio for select using (true);
create policy "areas_write_auth" on public.areas_servicio for insert with check (auth.role() = 'authenticated');
create policy "areas_update_auth" on public.areas_servicio for update using (auth.role() = 'authenticated');

create policy "reuniones_select_public" on public.reuniones for select using (true);
create policy "reuniones_insert_auth" on public.reuniones for insert with check (auth.role() = 'authenticated');
create policy "reuniones_update_auth" on public.reuniones for update using (auth.role() = 'authenticated');
create policy "reuniones_delete_auth" on public.reuniones for delete using (auth.role() = 'authenticated');

create policy "asistencia_select_public" on public.asistencia for select using (true);
create policy "asistencia_insert_auth" on public.asistencia for insert with check (auth.role() = 'authenticated');
create policy "asistencia_update_auth" on public.asistencia for update using (auth.role() = 'authenticated');
create policy "asistencia_delete_auth" on public.asistencia for delete using (auth.role() = 'authenticated');

-- La vista hereda RLS de las tablas base (security_invoker en PG15+ de Supabase)
alter view public.v_asistencia set (security_invoker = true);

-- ============================================================
-- 8. Catálogo inicial de áreas de servicio
-- ============================================================
insert into public.areas_servicio (nombre, color, orden, activo, es_principal) values
  ('REUNION',              '#4f46e5', 1, true, true),
  ('UNT Kids',             '#f59e0b', 2, true, false),
  ('UNT Teens',            '#ec4899', 3, true, false),
  ('UNT Jóvenes',          '#8b5cf6', 4, true, false),
  ('UNT Plus',             '#a855f7', 5, true, false),
  ('Mujeres',              '#e11d48', 6, true, false),
  ('Hombres',              '#0ea5e9', 7, true, false),
  ('Urbano & Influencers', '#14b8a6', 8, true, false),
  ('Vigilia',              '#334155', 9, true, false),
  ('Kairos',               '#65a30d', 10, true, false)
on conflict (nombre) do nothing;
