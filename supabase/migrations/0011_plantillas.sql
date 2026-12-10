-- Plantillas de plan (Bloque 3): "Brackets metálicos 18 meses" se guarda una vez y se aplica a un paciente nuevo.
-- El contenido (jsonb) guarda qué se hace, no cuánto costaba: al usarla se toman los precios de hoy del catálogo (src/lib/plantillas.ts).
-- Misma receta de siempre: RLS por es_miembro(clinica_id), borrado_en, bitácora y borrado suave.
create table public.plantillas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  nombre text not null check (btrim(nombre) <> ''),
  contenido jsonb not null check (jsonb_typeof(contenido) = 'object' and coalesce(jsonb_typeof(contenido -> 'etapas'), '') = 'array'),
  creado_en timestamptz not null default now(),
  borrado_en timestamptz
);
create unique index plantillas_nombre_unico on public.plantillas (clinica_id, nombre) where borrado_en is null;

create trigger plantillas_bitacora after insert or update on public.plantillas for each row execute function public.registrar_bitacora();
create trigger plantillas_borrar_suave before delete on public.plantillas for each row execute function public.borrar_suave();
alter table public.plantillas enable row level security;
create policy plantillas_ver on public.plantillas for select to authenticated using (public.es_miembro(clinica_id));
create policy plantillas_sumar on public.plantillas for insert to authenticated with check (public.es_miembro(clinica_id));
create policy plantillas_editar on public.plantillas for update to authenticated using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id));
revoke all on public.plantillas from anon, authenticated;
grant select, insert, update on public.plantillas to authenticated;
