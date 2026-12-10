-- v1.3.0, bloque C: respuesta del paciente, historial de envíos y aperturas, y corregir un estado marcado por error.
-- plan_eventos es el historial de cada plan: lo escriben las funciones con la llave de servicio (aperturas, respuestas del paciente, correos), el trigger
-- (correcciones) y, solo para "envio_whatsapp", la clínica misma (el WhatsApp se abre en el navegador de quien envía, la base no se entera sola).
create table public.plan_eventos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null references public.planes (id),
  tipo text not null check (tipo in ('envio_correo', 'envio_whatsapp', 'abierto', 'paciente_acepta', 'paciente_dudas', 'paciente_agendar', 'estado_corregido')),
  detalle text, -- en estado_corregido, el estado anterior
  usuario_id uuid, -- null cuando es el paciente
  creado_en timestamptz not null default now()
);
create index on public.plan_eventos (plan_id, creado_en desc);

-- Sin permisos para anon, y la app (authenticated) solo lee y agrega: ni update, ni delete, ni truncate aunque una política se equivocara.
revoke all on public.plan_eventos from anon;
revoke update, delete, truncate on public.plan_eventos from authenticated;
-- Un miembro solo escribe estas cuatro columnas: la fecha y el detalle los pone la base (si no, una asistente podría fechar un envío en 2030).
revoke insert on public.plan_eventos from authenticated;
grant insert (clinica_id, plan_id, tipo, usuario_id) on public.plan_eventos to authenticated;
alter table public.plan_eventos enable row level security;
create policy plan_eventos_ver on public.plan_eventos for select to authenticated using (public.es_miembro(clinica_id));
-- Un miembro solo anota que abrió WhatsApp, a su nombre, en un plan enviado de su clínica. No hay política de update ni de delete: nadie los cambia.
create policy plan_eventos_whatsapp on public.plan_eventos for insert to authenticated with check (
  tipo = 'envio_whatsapp' and usuario_id = auth.uid() and public.es_miembro(clinica_id)
  and exists (select 1 from public.planes p where p.id = plan_id and p.clinica_id = plan_eventos.clinica_id and p.estado = 'enviado')
);

-- Anota un evento solo si no hay otro igual del mismo plan en los últimos `p_minutos` (el paciente que toca diez veces el mismo botón deja una marca).
-- El candado por plan y tipo hace que dos toques a la vez no anoten dos. Devuelve si anotó. Solo la llave de servicio la llama.
create function public.anotar_evento(p_plan uuid, p_tipo text, p_minutos int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  clinica uuid;
begin
  select clinica_id into clinica from public.planes where id = p_plan;
  if clinica is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_plan::text || p_tipo, 0));
  if exists (select 1 from public.plan_eventos where plan_id = p_plan and tipo = p_tipo and creado_en > now() - make_interval(mins => p_minutos)) then
    return false;
  end if;
  insert into public.plan_eventos (clinica_id, plan_id, tipo) values (clinica, p_plan, p_tipo);
  return true;
end
$$;
revoke execute on function public.anotar_evento(uuid, text, int) from public, anon, authenticated;
grant execute on function public.anotar_evento(uuid, text, int) to service_role;

-- La última respuesta del paciente por plan, para la lista de planes. Si la clínica corrigió el estado después, ya no cuenta (la respuesta era de antes).
-- security_invoker: se filtra con las políticas de quien consulta (cada clínica ve lo suyo).
create view public.plan_ultima_respuesta with (security_invoker = true) as
select distinct on (e.plan_id) e.plan_id, e.tipo, e.creado_en
from public.plan_eventos e
where e.tipo like 'paciente\_%'
  and not exists (select 1 from public.plan_eventos c where c.plan_id = e.plan_id and c.tipo = 'estado_corregido' and c.creado_en > e.creado_en)
order by e.plan_id, e.creado_en desc;
revoke all on public.plan_ultima_respuesta from anon, authenticated;
grant select on public.plan_ultima_respuesta to authenticated;

-- planes_guardia: sale lo mismo que en 0022; solo cambia la regla de un plan cerrado: un doctor puede devolver un aceptado o rechazado a enviado.
create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[];
  al_enviar text[] := array['estado', 'numero', 'token', 'pdf_path', 'enviado_en'];
  es_doc boolean;
  cambio_contenido boolean;
  bump_interno boolean;
  corrige boolean := false;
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
      corrige := old.estado in ('aceptado', 'rechazado') and new.estado = 'enviado' and public.es_doctor(new.clinica_id);
      if not ((old.estado in ('enviado', 'vencido') and new.estado in ('aceptado', 'rechazado')) or (old.estado = 'rechazado' and new.estado = 'aceptado') or corrige) then
        raise exception 'Ese cambio de estado no es válido.';
      end if;
    end if;
    -- Al corregir (solo un doctor) la fecha y el archivo de aceptación se borran aquí, no se confía en lo que mande el navegador.
    if corrige then
      new.aceptado_en := null;
      new.aceptado_archivo := null;
    end if;
    -- La fecha y el archivo de aceptación solo viajan con el paso a aceptado (o con la corrección, que los vacía); lo demás, solo el estado y el borrado.
    libres := case when (new.estado = 'aceptado' and old.estado <> 'aceptado') or corrige then array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'] else array['estado', 'borrado_en'] end;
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
  cambio_contenido := (new.nombre, new.paciente_id, new.vigencia_dias, new.descuento_nombre, new.descuento_tipo, new.descuento_valor, new.anexos_elegidos)
    is distinct from (old.nombre, old.paciente_id, old.vigencia_dias, old.descuento_nombre, old.descuento_tipo, old.descuento_valor, old.anexos_elegidos);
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
      -- Un plan enviado sin número, enlace o PDF no tendría qué abrir el paciente.
      if new.numero is null or new.token is null or new.pdf_path is null then
        raise exception 'Para enviar el plan hacen falta el número, el enlace y el PDF.';
      end if;
      -- El número que lleva el documento es el que se reservó para este plan.
      if not public.numero_reservado(new.id, new.numero) then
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

-- Al corregir un estado queda anotado quién y cuándo. security definer: quien corrige es un doctor, que no tiene permiso de escribir eventos.
create function public.planes_anotar_correccion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.plan_eventos (clinica_id, plan_id, tipo, detalle, usuario_id) values (new.clinica_id, new.id, 'estado_corregido', old.estado, auth.uid());
  return new;
end
$$;
create trigger planes_correccion after update of estado on public.planes
for each row when (old.estado in ('aceptado', 'rechazado') and new.estado = 'enviado') execute function public.planes_anotar_correccion();
