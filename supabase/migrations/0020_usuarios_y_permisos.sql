-- Bloque D (v1.1.0): usuarios de la clínica y quién puede cambiar qué.
-- Por qué en la base y no solo en la pantalla: el precio y el catálogo salen en el presupuesto que firma el doctor; si la asistente pudiera
-- cambiarlos llamando directo a la API, la pantalla de solo lectura no protegería nada. Decisión del equipo: solo el doctor edita precios,
-- tratamientos, hallazgos, Ajustes y usuarios; la asistente arma pacientes y planes (incluida la línea libre y las plantillas) y los manda a aprobar.

-- 1) Catálogo y Ajustes: ver sigue siendo de todo miembro; sumar y editar pasa a ser solo del doctor.
do $$
declare t text;
begin
  foreach t in array array['hallazgos', 'tratamientos', 'hallazgo_tratamiento', 'tratamiento_tarifa'] loop
    execute format('drop policy %I on public.%I', t || '_sumar', t);
    execute format('drop policy %I on public.%I', t || '_editar', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.es_doctor(clinica_id))', t || '_sumar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.es_doctor(clinica_id)) with check (public.es_doctor(clinica_id))', t || '_editar', t);
  end loop;
end
$$;

drop policy clinicas_editar on public.clinicas;
create policy clinicas_editar on public.clinicas for update to authenticated
  using (public.es_doctor(id)) with check (public.es_doctor(id));

-- 2) La clínica nunca se queda sin un doctor activo que PUEDA ENTRAR, sea quien sea el que lo intente (pantalla, API o base).
-- Se frena cuando una fila de doctor activo deja de serlo (cambia de rol, se desactiva o se muda) y no queda otro doctor activo.
-- Un doctor invitado que todavía no abrió el enlace o no eligió contraseña no cuenta: sin él la clínica quedaría sin nadie que apruebe.
-- Por eso es security definer (lee auth.users). El candado serializa dos intentos a la vez (dos doctores quitándose el rol al mismo tiempo):
-- sin él, cada uno vería al otro todavía activo.
create function public.proteger_ultimo_doctor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.rol = 'doctor' and old.borrado_en is null
     and not (new.rol = 'doctor' and new.borrado_en is null and new.clinica_id = old.clinica_id) then
    perform pg_advisory_xact_lock(hashtextextended(old.clinica_id::text, 0));
    if not exists (
      select 1 from public.miembros m join auth.users u on u.id = m.user_id
      where m.clinica_id = old.clinica_id and m.rol = 'doctor' and m.borrado_en is null and m.user_id <> old.user_id
        and u.email_confirmed_at is not null and coalesce(u.encrypted_password, '') <> ''
    ) then
      raise exception 'La clínica necesita al menos un doctor activo que ya pueda ingresar. Primero agregue o reactive a otro doctor.';
    end if;
  end if;
  return new;
end
$$;
create trigger miembros_ultimo_doctor before update on public.miembros
  for each row execute function public.proteger_ultimo_doctor();

-- 3) La pantalla de usuarios necesita el correo (vive en auth.users, que la app no puede leer): solo lo entrega a un doctor de esa clínica.
create function public.miembros_con_correo(clinica uuid)
returns table (user_id uuid, nombre text, correo text, rol text, codigo_colegio text, borrado_en timestamptz, pendiente boolean)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.nombre, u.email::text, m.rol, m.codigo_colegio, m.borrado_en, (u.email_confirmed_at is null or coalesce(u.encrypted_password, '') = '')
  from public.miembros m join auth.users u on u.id = m.user_id
  where m.clinica_id = clinica and public.es_doctor(clinica)
  order by m.borrado_en is not null, m.rol <> 'doctor', lower(coalesce(m.nombre, ''))
$$;
revoke execute on function public.miembros_con_correo(uuid) from public, anon;
grant execute on function public.miembros_con_correo(uuid) to authenticated;

-- 4) Para la función que invita: ¿ese correo ya tiene cuenta? Solo la llave de servicio la ejecuta (revela si un correo existe).
create function public.cuenta_por_correo(correo text) returns table (user_id uuid, confirmado boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email_confirmed_at is not null from auth.users u where lower(u.email) = lower(correo) limit 1
$$;
revoke execute on function public.cuenta_por_correo(text) from public, anon, authenticated;
grant execute on function public.cuenta_por_correo(text) to service_role;
