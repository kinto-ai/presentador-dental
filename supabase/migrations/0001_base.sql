-- Base del presentador de planes: clínicas, miembros, bitácora, acceso por clínica y borrado suave.
-- Reglas (spec §9): los datos de cada clínica van separados; nada se borra de verdad (se guarda 5 años); queda anotado quién hizo qué.

create table public.clinicas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  contacto text,
  correo text,
  logo_path text,
  color text,
  texto_impuestos text,
  vigencia_dias int not null default 30 check (vigencia_dias > 0),
  borrado_en timestamptz
);

create table public.miembros (
  user_id uuid not null references auth.users (id),
  clinica_id uuid not null references public.clinicas (id),
  rol text not null check (rol in ('doctor', 'asistente')),
  nombre text,
  codigo_colegio text,
  borrado_en timestamptz,
  primary key (user_id, clinica_id)
);
create index on public.miembros (clinica_id);

create table public.bitacora (
  id bigint generated always as identity primary key,
  clinica_id uuid not null references public.clinicas (id),
  user_id uuid,
  tabla text not null,
  fila_id text not null,
  accion text not null check (accion in ('insert', 'update')),
  antes jsonb,
  despues jsonb,
  en timestamptz not null default now()
);
create index on public.bitacora (clinica_id, en desc);

-- Acceso: ¿la persona que consulta pertenece (con membresía vigente) a esa clínica?
-- security definer para que la política de `miembros` pueda usarla sin llamarse a sí misma.
create function public.es_miembro(clinica uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.miembros
    where user_id = auth.uid() and clinica_id = clinica and borrado_en is null
  )
$$;

create function public.es_doctor(clinica uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.miembros
    where user_id = auth.uid() and clinica_id = clinica and rol = 'doctor' and borrado_en is null
  )
$$;

-- Bitácora: se pone en cualquier tabla con `create trigger ... after insert or update ... execute function public.registrar_bitacora()`.
-- Argumentos opcionales: columna que trae la clínica (por defecto clinica_id) y columna que identifica la fila (por defecto id).
create function public.registrar_bitacora() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  col_clinica text := coalesce(tg_argv[0], 'clinica_id');
  col_fila text := coalesce(tg_argv[1], 'id');
  nueva jsonb := to_jsonb(new);
begin
  insert into public.bitacora (clinica_id, user_id, tabla, fila_id, accion, antes, despues)
  values (
    (nueva ->> col_clinica)::uuid, auth.uid(), tg_table_name, nueva ->> col_fila, lower(tg_op),
    case when tg_op = 'UPDATE' then to_jsonb(old) end, nueva
  );
  return new;
end
$$;

-- Nada se borra de verdad: un DELETE (que solo puede venir de la base, a los usuarios se les quita el permiso) marca borrado_en.
create function public.borrar_suave() returns trigger
language plpgsql set search_path = '' as $$
begin
  execute format('update %s set borrado_en = now() where ctid = $1', tg_relid::regclass) using old.ctid;
  return null;
end
$$;

create function public.bitacora_solo_agrega() returns trigger
language plpgsql as $$
begin
  raise exception 'La bitácora no se edita ni se borra';
end
$$;

create trigger clinicas_bitacora after insert or update on public.clinicas
  for each row execute function public.registrar_bitacora('id', 'id');
create trigger miembros_bitacora after insert or update on public.miembros
  for each row execute function public.registrar_bitacora('clinica_id', 'user_id');
create trigger clinicas_borrar_suave before delete on public.clinicas
  for each row execute function public.borrar_suave();
create trigger miembros_borrar_suave before delete on public.miembros
  for each row execute function public.borrar_suave();
create trigger bitacora_solo_agrega before update or delete on public.bitacora
  for each row execute function public.bitacora_solo_agrega();

alter table public.clinicas enable row level security;
alter table public.miembros enable row level security;
alter table public.bitacora enable row level security;

create policy clinicas_ver on public.clinicas for select to authenticated using (public.es_miembro(id));
create policy clinicas_editar on public.clinicas for update to authenticated
  using (public.es_miembro(id)) with check (public.es_miembro(id));

create policy miembros_ver on public.miembros for select to authenticated using (public.es_miembro(clinica_id));
-- Sumar gente o cambiar un rol solo lo hace un doctor de esa clínica (un asistente no se sube de rol).
create policy miembros_sumar on public.miembros for insert to authenticated with check (public.es_doctor(clinica_id));
create policy miembros_editar on public.miembros for update to authenticated
  using (public.es_doctor(clinica_id)) with check (public.es_doctor(clinica_id));

create policy bitacora_ver on public.bitacora for select to authenticated using (public.es_miembro(clinica_id));

-- Permisos: sin sesión no se toca nada; con sesión, solo lo que las políticas dejan. Nadie borra ni escribe la bitácora a mano.
revoke all on public.clinicas, public.miembros, public.bitacora from anon, authenticated;
grant select, update on public.clinicas to authenticated;
grant select, insert, update on public.miembros to authenticated;
grant select on public.bitacora to authenticated;
