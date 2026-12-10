-- 0035: tres cosas de la validación final. SOLO aditiva: dos columnas nuevas en pacientes, una guardia y una opción más de ortodoncia.
--
-- 1. Notas internas del paciente (texto libre, máximo 2000 letras). Solo las ve la clínica: ninguna función ni el documento del paciente las lee.
-- 2. Archivar un paciente = ocultarlo, nunca borrarlo. Es una columna aparte (archivado_en) y NO borrado_en: borrado_en apaga el enlace público y el envío por correo
--    de sus planes (presupuesto-publico y enviar-presupuesto lo miran), y un paciente archivado debe seguir con sus enlaces ya enviados funcionando.
--    Archivar y reactivar solo lo hace un doctor; a un paciente archivado no se le crean planes.
-- 3. Ortodoncia: "Desarmonía esquelética" como opción más de "Mordida y alineación" (el check de problemas la deja pasar).

alter table public.pacientes add column notas text check (notas is null or char_length(notas) <= 2000);
alter table public.pacientes add column archivado_en timestamptz;

-- Archivar o reactivar (cambiar archivado_en): solo un doctor de la clínica. Sin sesión (auth.uid() nulo: la base misma) no se frena, igual que planes_guardia.
create function public.pacientes_guardia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.archivado_en is distinct from (case when tg_op = 'UPDATE' then old.archivado_en end) and not public.es_doctor(new.clinica_id) then
    raise exception 'Solo un doctor puede archivar o reactivar un paciente.';
  end if;
  return new;
end
$$;
create trigger pacientes_guardia before insert or update on public.pacientes
  for each row execute function public.pacientes_guardia();

-- A un paciente archivado no se le crea un plan (ni una copia, ni una versión nueva), ni se le pasa uno que ya existe. Los planes que ya tiene no se tocan.
create function public.planes_paciente_activo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.paciente_id is not distinct from old.paciente_id then return new; end if;
  if exists (select 1 from public.pacientes where id = new.paciente_id and archivado_en is not null) then
    raise exception 'Este paciente está archivado. Reactívelo para crearle planes.';
  end if;
  return new;
end
$$;
create trigger planes_paciente_activo before insert or update of paciente_id on public.planes
  for each row execute function public.planes_paciente_activo();

alter table public.ortodoncia drop constraint ortodoncia_problemas_check;
alter table public.ortodoncia add constraint ortodoncia_problemas_check check (problemas <@ array['apinamiento', 'diastema', 'mordida_abierta', 'mordida_profunda', 'mordida_cruzada_anterior', 'mordida_cruzada_posterior', 'resalte', 'desvio_linea_media', 'desarmonia_esqueletica']);
