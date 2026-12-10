-- Ajustes de la base tras la revisión: clínica borrada sin acceso, bitácora sin ruido y funciones de acceso solo para quien ingresó.
-- Regla para las lecturas (las políticas de SELECT NO filtran borrado_en, o el PATCH con RETURNING se rompería):
-- el front siempre consulta con .is('borrado_en', null).

-- Una clínica borrada ya no da acceso a nadie: la membresía vale solo si la clínica no está borrada.
create or replace function public.es_miembro(clinica uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.miembros m join public.clinicas c on c.id = m.clinica_id
    where m.user_id = auth.uid() and m.clinica_id = clinica and m.borrado_en is null and c.borrado_en is null
  )
$$;

create or replace function public.es_doctor(clinica uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.miembros m join public.clinicas c on c.id = m.clinica_id
    where m.user_id = auth.uid() and m.clinica_id = clinica and m.rol = 'doctor' and m.borrado_en is null and c.borrado_en is null
  )
$$;

revoke execute on function public.es_miembro(uuid), public.es_doctor(uuid) from public, anon;
grant execute on function public.es_miembro(uuid), public.es_doctor(uuid) to authenticated;

-- Un update que no cambia nada no deja fila en la bitácora.
create or replace function public.registrar_bitacora() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  col_clinica text := coalesce(tg_argv[0], 'clinica_id');
  col_fila text := coalesce(tg_argv[1], 'id');
  nueva jsonb := to_jsonb(new);
begin
  if tg_op = 'UPDATE' and old is not distinct from new then return new; end if;
  insert into public.bitacora (clinica_id, user_id, tabla, fila_id, accion, antes, despues)
  values (
    (nueva ->> col_clinica)::uuid, auth.uid(), tg_table_name, nueva ->> col_fila, lower(tg_op),
    case when tg_op = 'UPDATE' then to_jsonb(old) end, nueva
  );
  return new;
end
$$;
