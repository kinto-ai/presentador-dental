-- 0040: eliminar un paciente además de archivarlo (el sistema de referencia tiene ELIMINAR). SOLO aditiva: la app publicada no elimina pacientes.
-- Eliminar = borrado suave (borrado_en), como todo en esta base: desaparece de la app y el administrador lo recupera desde la base si la clínica se equivoca. Sin papelera en pantalla.
-- Reglas (con sesión; sin sesión, que es la base misma o el administrador, no se frena, igual que pacientes_guardia y planes_guardia):
--   1. Solo un doctor elimina. Antes de esta migración cualquier miembro (también la asistente) podía poner borrado_en: la guardia solo miraba archivado_en.
--   2. No se elimina un paciente que tenga un plan enviado alguna vez (enviado, aceptado, rechazado o vencido, aunque ese plan se haya archivado): tiene el enlace
--      activo del paciente y es parte del expediente clínico, que hay que conservar. Para esos, archivar.
--   3. Desde la app no se recupera (quitar borrado_en con sesión se rechaza).
--   4. Al eliminarlo, sus planes sin enviar (borrador, por aprobar, aprobado) se eliminan con él, con la misma fecha.

create or replace function public.pacientes_guardia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.archivado_en is distinct from (case when tg_op = 'UPDATE' then old.archivado_en end) and not public.es_doctor(new.clinica_id) then
    raise exception 'Solo un doctor puede archivar o reactivar un paciente.';
  end if;
  if tg_op = 'UPDATE' and new.borrado_en is distinct from old.borrado_en then
    if not public.es_doctor(new.clinica_id) then
      raise exception 'Solo un doctor puede eliminar un paciente.';
    end if;
    if new.borrado_en is null then
      raise exception 'Un paciente eliminado no se recupera desde la app.';
    end if;
    if exists (select 1 from public.planes where paciente_id = new.id
               and (enviado_en is not null or estado in ('enviado', 'aceptado', 'rechazado', 'vencido'))) then
      raise exception 'Este paciente tiene planes enviados: no se puede eliminar. Archívelo en vez de eliminarlo.';
    end if;
  end if;
  return new;
end
$$;

create function public.pacientes_elimina_borradores() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.borrado_en is null and new.borrado_en is not null then
    update public.planes set borrado_en = new.borrado_en where paciente_id = new.id and borrado_en is null;
  end if;
  return null;
end
$$;
create trigger pacientes_elimina_borradores after update of borrado_en on public.pacientes
  for each row execute function public.pacientes_elimina_borradores();
