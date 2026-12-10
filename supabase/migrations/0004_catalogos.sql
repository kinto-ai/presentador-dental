-- Catálogos de la clínica (hallazgos, tratamientos, sugerencias), tarifas mínimas del Colegio y archivos (logo, consentimiento firmado).
-- Cada tabla de la clínica sigue la receta del Bloque 0: RLS por es_miembro(clinica_id), borrado_en, bitácora y borrado suave.

-- Datos de la clínica que el consentimiento necesita. `contacto` ya existe y se usa para los teléfonos.
alter table public.clinicas add column direccion text;

create table public.hallazgos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  grupo text not null,
  nombre text not null check (btrim(nombre) <> ''),
  usa_dientes boolean not null default true,
  usa_caras boolean not null default false,
  texto_paciente text not null default '',
  dibujo text,
  borrado_en timestamptz,
  unique (id, clinica_id)
);

create table public.tratamientos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  grupo text not null,
  nombre text not null check (btrim(nombre) <> ''),
  unidad text not null check (unidad in ('unidad', 'diente', 'arcada', 'cuotas')),
  precio int not null default 0 check (precio >= 0),
  -- La clínica aún no dio sus precios: los cargados son de ejemplo y la pantalla lo avisa hasta que alguien los cambie.
  precio_es_ejemplo boolean not null default true,
  texto_paciente text not null default '',
  borrado_en timestamptz,
  unique (id, clinica_id)
);

-- Dos hallazgos (o tratamientos) con el mismo nombre confunden al armar el plan; un nombre borrado se puede volver a usar.
create unique index hallazgos_nombre_unico on public.hallazgos (clinica_id, nombre) where borrado_en is null;
create unique index tratamientos_nombre_unico on public.tratamientos (clinica_id, nombre) where borrado_en is null;

-- Cambiar el precio lo vuelve un precio real de la clínica, sin depender de que la pantalla se acuerde de avisarlo.
create function public.marcar_precio_editado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.precio is distinct from old.precio then new.precio_es_ejemplo := false; end if;
  return new;
end
$$;
create trigger tratamientos_precio_editado before update on public.tratamientos
  for each row execute function public.marcar_precio_editado();

-- Tabla común a todas las clínicas (Colegio de Cirujanos y Cirujanas Dentistas). Solo lectura para quien ingresó.
create table public.tarifas_colegio (
  codigo text primary key,
  descripcion text not null,
  unidad text not null check (unidad in ('unidad', 'diente', 'arcada', 'cuotas')),
  minimo int not null check (minimo > 0),
  vigente_desde date not null,
  fuente text
);

-- Las claves foráneas llevan clinica_id para que una fila de una clínica nunca apunte a algo de otra.
create table public.hallazgo_tratamiento (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  hallazgo_id uuid not null,
  tratamiento_id uuid not null,
  borrado_en timestamptz,
  unique (hallazgo_id, tratamiento_id),
  foreign key (hallazgo_id, clinica_id) references public.hallazgos (id, clinica_id),
  foreign key (tratamiento_id, clinica_id) references public.tratamientos (id, clinica_id)
);

create table public.tratamiento_tarifa (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  tratamiento_id uuid not null,
  tarifa_codigo text not null references public.tarifas_colegio (codigo),
  borrado_en timestamptz,
  unique (tratamiento_id, tarifa_codigo),
  foreign key (tratamiento_id, clinica_id) references public.tratamientos (id, clinica_id)
);

create index on public.hallazgos (clinica_id);
create index on public.tratamientos (clinica_id);
create index on public.hallazgo_tratamiento (clinica_id);
create index on public.hallazgo_tratamiento (tratamiento_id);
create index on public.tratamiento_tarifa (clinica_id);

do $$
declare t text;
begin
  foreach t in array array['hallazgos', 'tratamientos', 'hallazgo_tratamiento', 'tratamiento_tarifa'] loop
    execute format('create trigger %I after insert or update on public.%I for each row execute function public.registrar_bitacora()', t || '_bitacora', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.borrar_suave()', t || '_borrar_suave', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.es_miembro(clinica_id))', t || '_ver', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.es_miembro(clinica_id))', t || '_sumar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id))', t || '_editar', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end
$$;

alter table public.tarifas_colegio enable row level security;
create policy tarifas_colegio_ver on public.tarifas_colegio for select to authenticated using (true);
revoke all on public.tarifas_colegio from anon, authenticated;
grant select on public.tarifas_colegio to authenticated;

-- Archivos: un solo bucket privado; el primer tramo de la ruta es la clínica ({clinica_id}/logo-...png) y de ahí sale el permiso.
-- Sin SVG ni HTML (podrían traer scripts). Nadie borra ni reemplaza archivos desde la app: no hay política de delete ni update.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinica-archivos', 'clinica-archivos', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function public.es_miembro_de_carpeta(ruta text) returns boolean
language sql stable set search_path = '' as $$
  select case when (storage.foldername(ruta))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.es_miembro(((storage.foldername(ruta))[1])::uuid) else false end
$$;
revoke execute on function public.es_miembro_de_carpeta(text) from public, anon;
grant execute on function public.es_miembro_de_carpeta(text) to authenticated;

create policy archivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'clinica-archivos' and public.es_miembro_de_carpeta(name));
create policy archivos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'clinica-archivos' and public.es_miembro_de_carpeta(name));
