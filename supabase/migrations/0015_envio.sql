-- Envío y seguimiento (Bloque 5): número correlativo, enlace público, PDF enviado y fecha de envío puesta por la base.
-- Por qué en la base: el paciente tiene en la mano un enlace y un PDF. Que el número no se repita, que el enlace tenga la forma esperada y no se
-- comparta entre planes, y que el PDF viva en la carpeta de la clínica, no puede depender de que la pantalla se porte bien.

alter table public.planes
  add column pdf_path text, -- ruta en el bucket clinica-archivos: {clinica_id}/presupuestos/{plan_id}/v{version}.pdf
  add column correo_enviado_en timestamptz, -- la anota la función enviar-presupuesto cuando Resend aceptó el correo
  add constraint planes_pdf_en_su_carpeta check (pdf_path is null or starts_with(pdf_path, clinica_id::text || '/presupuestos/' || id::text || '/')),
  add constraint planes_token_forma check (token is null or token ~ '^[A-Za-z0-9_-]{43}$'); -- 32 bytes en base64url, sin relleno
create unique index planes_token_unico on public.planes (token) where token is not null;
create unique index planes_numero_unico on public.planes (clinica_id, numero) where numero is not null;

-- Número correlativo por clínica y año (P-2026-0001). Repetible: un plan que ya tiene número recibe el mismo (un reintento no gasta otro).
-- El candado por clínica hace que dos envíos a la vez no calculen el mismo número; el índice único de arriba es la red de seguridad.
create function public.reservar_numero(plan uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  p public.planes;
  anio int := extract(year from now() at time zone 'America/Costa_Rica');
  siguiente int;
  n text;
begin
  select * into p from public.planes where id = plan and borrado_en is null;
  if not found or not public.es_miembro(p.clinica_id) then raise exception 'No encontramos este plan.'; end if;
  if p.estado <> 'aprobado' then raise exception 'Solo se envía un plan aprobado por el doctor.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.clinica_id::text, 0));
  select numero into n from public.planes where id = plan; -- otro envío del mismo plan pudo reservarlo mientras esperábamos el candado
  if n is not null then return n; end if;
  select coalesce(max(substring(numero from '(\d{4})$')::int), 0) + 1 into siguiente
  from public.planes where clinica_id = p.clinica_id and numero like 'P-' || anio || '-%';
  n := 'P-' || anio || '-' || lpad(siguiente::text, 4, '0');
  update public.planes set numero = n where id = plan;
  return n;
end
$$;
revoke execute on function public.reservar_numero(uuid) from public, anon;
grant execute on function public.reservar_numero(uuid) to authenticated;

-- Guardia de planes (misma de la 0014) con dos cambios: pdf_path viaja con el envío, y la fecha de envío la pone la base.
create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[] := array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'];
  al_enviar text[] := array['estado', 'numero', 'token', 'pdf_path', 'enviado_en'];
  es_doc boolean;
  cambio_contenido boolean;
  bump_interno boolean;
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.estado <> 'borrador' or new.aprobado_por is not null or new.aprobado_en is not null or new.confirmo_bajo_minimo then
      raise exception 'Un plan nuevo empieza en borrador, sin aprobación.';
    end if;
    new.contenido_version := 0;
    return new;
  end if;

  if old.estado = any (cerrados) then
    if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
      raise exception 'Este plan ya se envió y no se puede editar. Cree una nueva versión.';
    end if;
    if new.estado <> all (cerrados) then
      raise exception 'Un plan enviado no vuelve a edición. Cree una nueva versión.';
    end if;
    return new;
  end if;

  es_doc := public.es_doctor(new.clinica_id);
  bump_interno := tg_op = 'UPDATE' and pg_trigger_depth() > 1 and new.contenido_version = old.contenido_version + 1;
  new.aprobado_por := old.aprobado_por;
  new.aprobado_en := old.aprobado_en;
  new.contenido_version := old.contenido_version;
  cambio_contenido := (new.nombre, new.paciente_id, new.vigencia_dias, new.descuento_nombre, new.descuento_tipo, new.descuento_valor)
    is distinct from (old.nombre, old.paciente_id, old.vigencia_dias, old.descuento_nombre, old.descuento_tipo, old.descuento_valor);
  if cambio_contenido or bump_interno then
    new.contenido_version := old.contenido_version + 1;
    new.confirmo_bajo_minimo := false;
  end if;

  if new.estado is distinct from old.estado then
    if not ((old.estado = 'borrador' and new.estado in ('por_aprobar', 'aprobado'))
         or (old.estado = 'por_aprobar' and new.estado in ('borrador', 'aprobado'))
         or (old.estado = 'aprobado' and new.estado in ('borrador', 'enviado'))) then
      raise exception 'Ese cambio de estado no es válido.';
    end if;
    if new.estado = 'aprobado' then
      if not es_doc then raise exception 'Solo un doctor puede aprobar un plan.'; end if;
      new.aprobado_por := auth.uid();
      new.aprobado_en := now();
    elsif new.estado = 'borrador' then
      new.aprobado_por := null;
      new.aprobado_en := null;
      new.confirmo_bajo_minimo := false;
    elsif new.estado = 'enviado' then
      -- Se envía tal como se aprobó: ni un descuento, ni la vigencia, ni la aprobación viajan en el mismo UPDATE.
      if (to_jsonb(new) - al_enviar) is distinct from (to_jsonb(old) - al_enviar) then
        raise exception 'Un plan aprobado se envía tal como se aprobó: no puede cambiar nada más en el mismo paso.';
      end if;
      -- La fecha de envío (de donde cuenta la vigencia del enlace) la pone la base, no el navegador.
      new.enviado_en := now();
    end if;
  elsif old.estado in ('por_aprobar', 'aprobado') and cambio_contenido then
    new.estado := 'borrador';
    new.aprobado_por := null;
    new.aprobado_en := null;
  end if;

  if new.confirmo_bajo_minimo and not old.confirmo_bajo_minimo and not es_doc then
    raise exception 'Solo un doctor confirma un precio por debajo de la tarifa mínima.';
  end if;
  return new;
end
$$;
