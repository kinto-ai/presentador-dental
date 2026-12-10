-- Ronda de arreglos 1 del Bloque 5 (no se edita la 0015, ya está en el remoto).
-- 1. Rutas de archivos con forma exacta: un ".." en pdf_path pasaba el check de la 0015 y la función pública, que firma con la llave de servicio,
--    habría entregado el archivo de otra clínica (el cliente de Storage no codifica la ruta y la URL se normaliza).
-- 3. Estados cerrados: solo enviado -> aceptado o rechazado, y rechazado -> aceptado; "vencido" no se escribe (se calcula al mostrar);
--    la fecha y el archivo de aceptación solo viajan con el paso a aceptado.
-- 4. Número, enlace y PDF solo cambian al enviar; el número debe ser el reservado para ese plan y tener la forma P-AAAA-NNNN.
--    Para eso la reserva ya no escribe planes.numero (un UPDATE directo de la app no tiene forma de distinguirse del de la función): queda en su tabla.

alter table public.planes
  drop constraint planes_pdf_en_su_carpeta,
  drop constraint planes_archivo_en_su_carpeta,
  add constraint planes_pdf_en_su_carpeta check (pdf_path is null or pdf_path ~ ('^' || clinica_id::text || '/presupuestos/' || id::text || '/v[0-9]+(-[0-9]+)?\.pdf$')),
  add constraint planes_archivo_en_su_carpeta check (aceptado_archivo is null or aceptado_archivo ~ ('^' || clinica_id::text || '/aceptados/' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg|webp)$')),
  add constraint planes_numero_forma check (numero is null or numero ~ '^P-[0-9]{4}-[0-9]{4}$');

-- Números reservados: solo los toca reservar_numero (y la guardia, por numero_reservado). Sin políticas ni permisos: la app no lee ni escribe aquí.
create table public.numeros_reservados (
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid primary key,
  numero text not null check (numero ~ '^P-[0-9]{4}-[0-9]{4}$'),
  creado_en timestamptz not null default now(),
  unique (clinica_id, numero),
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id)
);
alter table public.numeros_reservados enable row level security;
revoke all on public.numeros_reservados from anon, authenticated;

create function public.numero_reservado(plan uuid, numero text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.numeros_reservados r where r.plan_id = plan and r.numero = numero_reservado.numero and public.es_miembro(r.clinica_id))
$$;
revoke execute on function public.numero_reservado(uuid, text) from public, anon;
grant execute on function public.numero_reservado(uuid, text) to authenticated; -- la guardia corre con quien envía; solo responde por planes de su clínica

create or replace function public.reservar_numero(plan uuid) returns text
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
  select r.numero into n from public.numeros_reservados r where r.plan_id = plan; -- repetible: el mismo plan recibe siempre el mismo número
  if n is not null then return n; end if;
  select coalesce(max(substring(r.numero from '(\d{4})$')::int), 0) + 1 into siguiente
  from public.numeros_reservados r where r.clinica_id = p.clinica_id and r.numero like 'P-' || anio || '-%';
  n := 'P-' || anio || '-' || lpad(siguiente::text, 4, '0');
  insert into public.numeros_reservados (clinica_id, plan_id, numero) values (p.clinica_id, plan, n);
  return n;
end
$$;

create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[];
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
    if new.numero is not null or new.token is not null or new.pdf_path is not null then
      raise exception 'El número, el enlace y el PDF se ponen al enviar el plan.';
    end if;
    new.contenido_version := 0;
    return new;
  end if;

  if old.estado = any (cerrados) then
    if new.estado is distinct from old.estado then
      if new.estado <> all (cerrados) then
        raise exception 'Un plan enviado no vuelve a edición. Cree una nueva versión.';
      end if;
      -- "vencido" no se escribe (se calcula al mostrar) y un aceptado ya no cambia de idea.
      if not ((old.estado in ('enviado', 'vencido') and new.estado in ('aceptado', 'rechazado')) or (old.estado = 'rechazado' and new.estado = 'aceptado')) then
        raise exception 'Ese cambio de estado no es válido.';
      end if;
    end if;
    -- La fecha y el archivo de aceptación solo viajan con el paso a aceptado; lo demás, solo el estado y el borrado.
    libres := case when new.estado = 'aceptado' and old.estado <> 'aceptado' then array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'] else array['estado', 'borrado_en'] end;
    if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then
      raise exception 'Este plan ya se envió y no se puede editar. Cree una nueva versión.';
    end if;
    return new;
  end if;

  -- Número, enlace y PDF solo se ponen en el paso de aprobado a enviado.
  if (new.numero, new.token, new.pdf_path) is distinct from (old.numero, old.token, old.pdf_path) and not (old.estado = 'aprobado' and new.estado = 'enviado') then
    raise exception 'El número, el enlace y el PDF se ponen al enviar el plan.';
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
      -- El número que lleva el documento es el que se reservó para este plan.
      if new.numero is not null and not public.numero_reservado(new.id, new.numero) then
        raise exception 'Ese número no está reservado para este plan.';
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
