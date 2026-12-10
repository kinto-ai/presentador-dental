-- Ronda de arreglos 1 del Bloque 3: un plan aprobado no cambia sin volver a borrador (no se edita la 0010, ya está en el remoto).
-- Lo que el doctor aprueba es lo que recibe el paciente; cada hueco de abajo dejaba cambiar algo sin que el doctor lo volviera a ver.

-- Número de versión del contenido: sube con cada cambio de ítems, etapas, descuento, vigencia, nombre, paciente, diagnóstico u ortodoncia
-- (también en borrador). La aprobación se hace "sobre la versión que el doctor vio" (src/pages/plan/Aprobar.tsx).
alter table public.planes add column contenido_version int not null default 0;

-- Guardia de planes (reemplaza la de la 0010). Lo nuevo:
--  * aprobado -> enviado solo puede cambiar estado, numero, token y enviado_en: nada más viaja en el mismo UPDATE (antes se colaba un descuento).
--  * vigencia, nombre y paciente cuentan como contenido (un plan aprobado vuelve a borrador si cambian) igual que el descuento.
--  * contenido_version la lleva la base; confirmo_bajo_minimo se borra con cualquier cambio de contenido, también en borrador.
--  * los triggers de contenido (más abajo) actualizan el plan marcando 'presentador.interno' para saltar esta guardia en su propio UPDATE.
create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[] := array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'];
  al_enviar text[] := array['estado', 'numero', 'token', 'enviado_en'];
  es_doc boolean;
  cambio_contenido boolean;
begin
  if auth.uid() is null or current_setting('presentador.interno', true) = 'si' then return new; end if;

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
  new.aprobado_por := old.aprobado_por;
  new.aprobado_en := old.aprobado_en;
  new.contenido_version := old.contenido_version;
  cambio_contenido := (new.nombre, new.paciente_id, new.vigencia_dias, new.descuento_nombre, new.descuento_tipo, new.descuento_valor)
    is distinct from (old.nombre, old.paciente_id, old.vigencia_dias, old.descuento_nombre, old.descuento_tipo, old.descuento_valor);
  if cambio_contenido then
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

-- Cualquier cambio en etapas, ítems, diagnósticos u ortodoncia: sube la versión del contenido, borra la confirmación de tarifa mínima y,
-- si el plan estaba por aprobar o aprobado, lo devuelve a borrador. Un update que no cambia nada no cuenta. Un plan ya enviado no se toca.
create or replace function public.plan_vuelve_a_borrador() returns trigger
language plpgsql set search_path = '' as $$
declare plan uuid;
begin
  if tg_op = 'UPDATE' and old is not distinct from new then return null; end if;
  plan := case when tg_argv[0] = 'etapa_id' then (select e.plan_id from public.etapas e where e.id = (to_jsonb(new) ->> 'etapa_id')::uuid) else (to_jsonb(new) ->> 'plan_id')::uuid end;
  perform set_config('presentador.interno', 'si', true);
  update public.planes set
    contenido_version = contenido_version + 1,
    confirmo_bajo_minimo = false,
    estado = case when estado in ('por_aprobar', 'aprobado') then 'borrador' else estado end,
    aprobado_por = case when estado in ('por_aprobar', 'aprobado') then null else aprobado_por end,
    aprobado_en = case when estado in ('por_aprobar', 'aprobado') then null else aprobado_en end
  where id = plan and estado not in ('enviado', 'aceptado', 'rechazado', 'vencido');
  perform set_config('presentador.interno', '', true);
  return null;
end
$$;
create trigger diagnosticos_vuelve_a_borrador after insert or update on public.diagnosticos for each row execute function public.plan_vuelve_a_borrador('plan_id');
create trigger ortodoncia_vuelve_a_borrador after insert or update on public.ortodoncia for each row execute function public.plan_vuelve_a_borrador('plan_id');

-- Un ítem no pasa a una etapa de otro plan y una etapa no pasa a otro plan (la pantalla nunca lo hace): dejaría el plan de origen aprobado con
-- menos contenido sin que nadie lo note. Moverse entre etapas del MISMO plan sí vale (y devuelve ese plan a borrador).
create function public.items_no_cambian_de_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.etapa_id <> old.etapa_id
    and (select e.plan_id from public.etapas e where e.id = new.etapa_id) is distinct from (select e.plan_id from public.etapas e where e.id = old.etapa_id) then
    raise exception 'Un tratamiento no se pasa a una etapa de otro plan.';
  end if;
  return new;
end
$$;
create trigger items_no_cambian_de_plan before update on public.items for each row execute function public.items_no_cambian_de_plan();

create function public.etapas_no_cambian_de_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.plan_id <> old.plan_id then raise exception 'Una etapa no se pasa a otro plan.'; end if;
  return new;
end
$$;
create trigger etapas_no_cambian_de_plan before update on public.etapas for each row execute function public.etapas_no_cambian_de_plan();

-- nueva_version: el plan de origen se bloquea (FOR UPDATE) mientras se copia, así dos pedidos a la vez no crean dos versiones.
create or replace function public.nueva_version(plan_id uuid) returns uuid
language plpgsql set search_path = '' as $$
#variable_conflict use_column
declare
  origen uuid := plan_id;
  p public.planes;
  nuevo uuid;
  existente uuid;
  e public.etapas;
  nueva_etapa uuid;
begin
  select * into p from public.planes where id = origen and borrado_en is null for update;
  if not found then raise exception 'No encontramos este plan.'; end if;
  if p.estado not in ('enviado', 'aceptado', 'rechazado', 'vencido') then
    raise exception 'Solo un plan ya enviado se versiona; los demás se editan directamente.';
  end if;
  select id into existente from public.planes where plan_anterior_id = origen and borrado_en is null order by version desc limit 1;
  if found then return existente; end if;

  insert into public.planes (clinica_id, paciente_id, nombre, version, plan_anterior_id, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor)
  values (p.clinica_id, p.paciente_id, p.nombre, p.version + 1, origen, p.vigencia_dias, p.descuento_nombre, p.descuento_tipo, p.descuento_valor)
  returning id into nuevo;

  for e in select * from public.etapas where plan_id = origen and borrado_en is null order by orden loop
    insert into public.etapas (clinica_id, plan_id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor)
    values (e.clinica_id, nuevo, e.orden, e.nombre, e.descripcion, e.descuento_nombre, e.descuento_tipo, e.descuento_valor)
    returning id into nueva_etapa;
    insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden)
    select clinica_id, nueva_etapa, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden
    from public.items where etapa_id = e.id and borrado_en is null;
  end loop;

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;
