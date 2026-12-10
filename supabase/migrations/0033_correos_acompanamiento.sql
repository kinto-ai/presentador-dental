-- Tanda 13: correos de acompañamiento a la CLÍNICA (no al paciente): bienvenida al crearse y "cómo crear el primer plan" al día siguiente.
-- Aditiva y compatible con la app publicada (1.3.0): columnas opcionales o con valor por defecto, y una tabla que la app no toca.

-- 1) Cuándo se creó la clínica. Las que ya existen quedan en null a propósito: no son "nuevas", así que nunca entran en la ventana de 24 a 72 horas
-- y no reciben un correo de bienvenida atrasado. Las nuevas (alta por enlace o cualquier insert, también de la app vieja) toman la fecha de hoy.
alter table public.clinicas add column creada_en timestamptz;
alter table public.clinicas alter column creada_en set default now();

-- 1b) La fecha la pone la base y nadie con sesión la cambia (mismo patrón que rechazar_autoborrado, 0003): sin esto un doctor podría moverla desde la API y volver a caer
-- en la ventana de 24 a 72 horas. Solo la administración (SQL o llave de servicio: auth.uid() es nulo) la toca.
create function public.rechazar_cambio_creada_en() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.creada_en is distinct from old.creada_en then
    raise exception 'La fecha de creación de la clínica no se cambia desde la aplicación';
  end if;
  return new;
end
$$;
create trigger clinicas_creada_en_fija before update on public.clinicas
  for each row execute function public.rechazar_cambio_creada_en();

-- 2) La casilla de Preferencias "Recibir correos de ayuda para empezar". La cambia solo el doctor: la política clinicas_editar (0020) ya exige es_doctor(id).
alter table public.clinicas add column correos_ayuda boolean not null default true;

-- 3) Qué correos de acompañamiento ya salieron (o se intentaron) por clínica. Solo la llave de servicio la lee y la escribe: sin esto, un doctor
-- podría borrar la marca y recibir el correo otra vez, o marcarla para no recibirlo sin pasar por la casilla.
-- enviado_en se pone al DECIDIR el envío (junto con intentos), antes de llamar a Resend: dos corridas a la vez no mandan dos correos. Si Resend falla se pone en null
-- (se desmarca) y la clínica se reintenta en una corrida posterior, hasta 3 intentos y con al menos 1 hora entre uno y otro.
create table public.correos_clinica (
  clinica_id uuid not null references public.clinicas (id),
  tipo text not null check (tipo in ('bienvenida', 'primer_plan')),
  intentos int not null default 0,
  ultimo_intento_en timestamptz,
  enviado_en timestamptz,
  primary key (clinica_id, tipo)
);
alter table public.correos_clinica enable row level security; -- sin políticas: nadie con sesión ve nada
revoke all on public.correos_clinica from public, anon, authenticated;
grant select, insert, update on public.correos_clinica to service_role;

-- 4) Reclama las clínicas a las que hoy toca el correo de "primer plan" y las marca en la misma sentencia.
-- Toca cuando: se creó hace entre 24 y 72 horas, no se borró, dejó prendida la casilla, no tiene NINGÚN plan (ni uno borrado: ya lo intentó) y tiene un doctor con correo.
-- No repite: el correo ya marcado, el que llegó a 3 intentos y el intento de hace menos de 1 hora (otra corrida en curso). La condición del ON CONFLICT se vuelve a
-- evaluar contra la fila ya confirmada, así que dos corridas simultáneas no reclaman la misma clínica aunque las dos la hayan visto libre.
create function public.correos_reclamar_primer_plan(limite int) returns table (clinica uuid, clinica_nombre text, doctor_nombre text, doctor_correo text)
language sql security definer set search_path = '' as $$
  with candidatas as (
    select c.id, c.nombre, d.nombre as doctor_nombre, d.email as doctor_correo
    from public.clinicas c
    cross join lateral (
      select m.nombre, u.email::text as email from public.miembros m join auth.users u on u.id = m.user_id
      where m.clinica_id = c.id and m.rol = 'doctor' and m.borrado_en is null and u.email is not null
      order by u.created_at limit 1
    ) d
    where c.borrado_en is null and c.correos_ayuda
      and c.creada_en between now() - interval '72 hours' and now() - interval '24 hours'
      and not exists (select 1 from public.planes p where p.clinica_id = c.id)
      and not exists (
        select 1 from public.correos_clinica k
        where k.clinica_id = c.id and k.tipo = 'primer_plan'
          and (k.enviado_en is not null or k.intentos >= 3 or k.ultimo_intento_en > now() - interval '1 hour')
      )
    order by c.creada_en
    limit greatest(limite, 0)
  ),
  tomadas as (
    insert into public.correos_clinica as k (clinica_id, tipo, intentos, ultimo_intento_en, enviado_en)
    select id, 'primer_plan', 1, now(), now() from candidatas
    on conflict (clinica_id, tipo) do update
      set intentos = k.intentos + 1, ultimo_intento_en = now(), enviado_en = now()
      where k.enviado_en is null and k.intentos < 3 and k.ultimo_intento_en <= now() - interval '1 hour'
    returning k.clinica_id
  )
  select c.id, c.nombre, c.doctor_nombre, c.doctor_correo from candidatas c join tomadas t on t.clinica_id = c.id
$$;
revoke execute on function public.correos_reclamar_primer_plan(int) from public, anon, authenticated;
grant execute on function public.correos_reclamar_primer_plan(int) to service_role;
