-- Pacientes (datos de salud, Ley 8968). Si hay encargado (menor de edad), el envío y la firma van a él (spec §9).
create table public.pacientes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  nombre text not null check (btrim(nombre) <> ''),
  cedula text,
  nacimiento date,
  telefono text,
  correo text,
  encargado_nombre text,
  encargado_cedula text,
  encargado_telefono text,
  encargado_correo text,
  consentimiento_firmado_en timestamptz,
  consentimiento_archivo text, -- ruta en el bucket clinica-archivos
  borrado_en timestamptz
);
create index on public.pacientes (clinica_id, nombre);

create trigger pacientes_bitacora after insert or update on public.pacientes
  for each row execute function public.registrar_bitacora();
create trigger pacientes_borrar_suave before delete on public.pacientes
  for each row execute function public.borrar_suave();

alter table public.pacientes enable row level security;
create policy pacientes_ver on public.pacientes for select to authenticated using (public.es_miembro(clinica_id));
create policy pacientes_sumar on public.pacientes for insert to authenticated with check (public.es_miembro(clinica_id));
create policy pacientes_editar on public.pacientes for update to authenticated
  using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id));
revoke all on public.pacientes from anon, authenticated;
grant select, insert, update on public.pacientes to authenticated;
