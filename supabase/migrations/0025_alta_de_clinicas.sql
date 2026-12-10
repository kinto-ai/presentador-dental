-- Bloque G (v1.2.0): alta de una clínica nueva por enlace de un solo uso.
-- Por qué con enlace y no con registro abierto: con registro abierto cualquiera crearía clínicas (y cuentas con acceso a datos de salud) en este Supabase.
-- Con enlace, solo entra quien el administrador aprobó. El enlace lo genera el administrador con la llave de servicio (scripts/enlace-alta.mjs); la clínica lo abre sin sesión.

-- 1) Los enlaces. Solo se guarda el HASH del código (sha256 en hexadecimal): quien lea esta tabla (un respaldo, un acceso de lectura) no puede armar un enlace usable.
-- Sin acceso para anon ni authenticated: lo tocan solo la llave de servicio (el script y la función alta-clinica).
create table public.altas (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  nombre_sugerido text not null check (btrim(nombre_sugerido) <> '' and length(nombre_sugerido) <= 120),
  creado_en timestamptz not null default now(),
  vence_en timestamptz not null default now() + interval '7 days',
  usado_en timestamptz,
  clinica_id uuid references public.clinicas (id),
  -- Intentos rechazados por usar un correo que ya tiene cuenta: tras 5 el enlace deja de servir (así un enlace filtrado no sirve para averiguar quién tiene cuenta).
  rechazos int not null default 0,
  -- Reserva de 2 minutos mientras un envío invita al doctor: así N envíos a la vez con el mismo enlace mandan UN solo correo (ver alta_reservar).
  reservado_hasta timestamptz
);
alter table public.altas enable row level security; -- sin políticas: nadie con sesión ve nada
revoke all on public.altas from public, anon, authenticated;
grant select, insert, update on public.altas to service_role;

-- 2) ¿El enlace sirve todavía? Devuelve el nombre sugerido de la clínica, o nada (inexistente, usado, vencido y bloqueado se ven igual).
create function public.alta_mirar(hash text) returns text
language sql stable security definer set search_path = '' as $$
  select nombre_sugerido from public.altas where token_hash = hash and usado_en is null and vence_en > now() and rechazos < 5
$$;

-- 2b) Reserva el enlace para UN envío (el que va a invitar al doctor). Un solo UPDATE atómico: los envíos simultáneos se serializan en el candado de la fila y solo el primero
-- encuentra el enlace libre; los demás reciben false (se muestran como "enlace que no sirve") SIN haber mandado ningún correo. Sin esto, un enlace filtrado agotaría el tope
-- de correos de Auth, que comparten todas las clínicas. La reserva vence sola a los 2 minutos por si la función se cae a medias.
create function public.alta_reservar(hash text) returns boolean
language sql security definer set search_path = '' as $$
  with r as (
    update public.altas set reservado_hasta = now() + interval '2 minutes'
    where token_hash = hash and usado_en is null and vence_en > now() and rechazos < 5 and (reservado_hasta is null or reservado_hasta <= now())
    returning 1
  )
  select exists (select 1 from r)
$$;

-- Suelta la reserva (la invitación falló o el correo no servía) para que la clínica pueda reintentar enseguida.
create function public.alta_soltar(hash text) returns void
language sql security definer set search_path = '' as $$
  update public.altas set reservado_hasta = null where token_hash = hash and usado_en is null
$$;

-- 3) Anota un intento rechazado por correo con cuenta (ver `rechazos`).
create function public.alta_rechazar(hash text) returns void
language sql security definer set search_path = '' as $$
  update public.altas set rechazos = rechazos + 1 where token_hash = hash and usado_en is null
$$;

-- 4) Todo o nada: gasta el enlace, crea la clínica (los anexos de fábrica los pone el trigger de 0021), le carga el catálogo base y suma al primer doctor.
-- El UPDATE que gasta el enlace es lo que serializa dos envíos a la vez: el segundo espera el candado de la fila, vuelve a mirar la condición y ya no encuentra
-- el enlace libre. Si cualquier paso falla, la transacción entera se deshace y el enlace queda sin gastar.
-- `usuario` es una cuenta de Auth ya creada por la función (la invitación); si esa persona ya pertenece a una clínica, se rechaza aquí también (defensa de segunda capa).
create function public.alta_crear_clinica(
  hash text, usuario uuid, p_nombre text, p_contacto text, p_direccion text, p_correo text, p_doctor_nombre text, p_codigo text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  alta uuid;
  nueva uuid;
begin
  -- Además de servir, el enlace tiene que seguir RESERVADO (por quien invitó): llamar esto sin reservar, o con la reserva vencida, se rechaza.
  update public.altas set usado_en = now(), reservado_hasta = null
  where token_hash = hash and usado_en is null and vence_en > now() and rechazos < 5 and reservado_hasta > now()
  returning id into alta;
  if alta is null then raise exception 'enlace_no_disponible'; end if;

  if exists (select 1 from public.miembros where user_id = usuario) then raise exception 'cuenta_en_uso'; end if;

  insert into public.clinicas (nombre, contacto, direccion, correo) values (p_nombre, p_contacto, p_direccion, p_correo) returning id into nueva;
  perform public.cargar_catalogo_base(nueva);
  insert into public.miembros (user_id, clinica_id, rol, nombre, codigo_colegio) values (usuario, nueva, 'doctor', p_doctor_nombre, p_codigo);
  update public.altas set clinica_id = nueva where id = alta;
  return nueva;
end
$$;

-- Solo la llave de servicio. Estas funciones se saltan las políticas de las tablas: si las ejecutara quien ingresó a la app, podría crear clínicas o sondear enlaces.
revoke execute on function public.alta_mirar(text), public.alta_reservar(text), public.alta_soltar(text), public.alta_rechazar(text),
  public.alta_crear_clinica(text, uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.alta_mirar(text), public.alta_reservar(text), public.alta_soltar(text), public.alta_rechazar(text),
  public.alta_crear_clinica(text, uuid, text, text, text, text, text, text) to service_role;
