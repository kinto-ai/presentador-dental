-- Aprobación del plan, bloqueo de lo ya enviado y versiones (Bloque 3).
-- Por qué en la base y no solo en la pantalla: el doctor firma lo que aprueba y el paciente recibe exactamente eso. Si una asistente pudiera
-- aprobar, o cambiar un precio después de la aprobación o del envío, el presupuesto recibido no sería el que el doctor vio.
-- Quien trabaja con sesión (auth.uid() no nulo) pasa por la guardia; la administración (migraciones, la base) no.

alter table public.planes add column confirmo_bajo_minimo boolean not null default false;

-- ¿El plan ya se envió (o tiene seguimiento posterior)? Solo responde por planes de la clínica de quien pregunta.
create function public.plan_cerrado(plan uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.estado in ('enviado', 'aceptado', 'rechazado', 'vencido') from public.planes p where p.id = plan and public.es_miembro(p.clinica_id)), false)
$$;
revoke execute on function public.plan_cerrado(uuid) from public, anon;
grant execute on function public.plan_cerrado(uuid) to authenticated;

-- Guardia de planes: nacimiento, transiciones de estado y quién aprueba.
--   borrador -> por_aprobar (cualquiera) | borrador o por_aprobar -> aprobado (solo doctor) | por_aprobar o aprobado -> borrador
--   aprobado -> enviado | enviado -> aceptado, rechazado o vencido (y entre ellos). Todo lo demás se rechaza.
create function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[] := array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'];
  es_doc boolean;
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.estado <> 'borrador' or new.aprobado_por is not null or new.aprobado_en is not null or new.confirmo_bajo_minimo then
      raise exception 'Un plan nuevo empieza en borrador, sin aprobación.';
    end if;
    return new;
  end if;

  -- Ya enviado: solo se mueve el seguimiento (estado, aceptado_en, aceptado_archivo) y el borrado; el contenido, nunca.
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
  -- Quién aprobó y cuándo lo pone la base, nunca lo que mande el cliente.
  new.aprobado_por := old.aprobado_por;
  new.aprobado_en := old.aprobado_en;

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
    end if;
  elsif old.estado in ('por_aprobar', 'aprobado')
    and (new.descuento_nombre, new.descuento_tipo, new.descuento_valor) is distinct from (old.descuento_nombre, old.descuento_tipo, old.descuento_valor) then
    -- Cambiar el descuento del plan deshace la revisión: el doctor tiene que volver a verlo.
    new.estado := 'borrador';
    new.aprobado_por := null;
    new.aprobado_en := null;
    new.confirmo_bajo_minimo := false;
  end if;

  if new.confirmo_bajo_minimo and not old.confirmo_bajo_minimo and not es_doc then
    raise exception 'Solo un doctor confirma un precio por debajo de la tarifa mínima.';
  end if;
  return new;
end
$$;
create trigger planes_guardia before insert or update on public.planes for each row execute function public.planes_guardia();

-- Un plan enviado no se toca por dentro: ni sus etapas, ítems, diagnósticos u ortodoncia (el argumento dice cómo llegar al plan).
create function public.bloquear_plan_cerrado() returns trigger
language plpgsql set search_path = '' as $$
declare plan uuid; antes uuid;
begin
  if auth.uid() is null then return new; end if;
  if tg_argv[0] = 'etapa_id' then
    plan := (select e.plan_id from public.etapas e where e.id = (to_jsonb(new) ->> 'etapa_id')::uuid);
    if tg_op = 'UPDATE' then antes := (select e.plan_id from public.etapas e where e.id = (to_jsonb(old) ->> 'etapa_id')::uuid); end if;
  else
    plan := (to_jsonb(new) ->> 'plan_id')::uuid;
    if tg_op = 'UPDATE' then antes := (to_jsonb(old) ->> 'plan_id')::uuid; end if;
  end if;
  if public.plan_cerrado(plan) or (antes is not null and public.plan_cerrado(antes)) then
    raise exception 'Este plan ya se envió y no se puede editar. Cree una nueva versión.';
  end if;
  return new;
end
$$;
create trigger etapas_plan_cerrado before insert or update on public.etapas for each row execute function public.bloquear_plan_cerrado('plan_id');
create trigger items_plan_cerrado before insert or update on public.items for each row execute function public.bloquear_plan_cerrado('etapa_id');
create trigger diagnosticos_plan_cerrado before insert or update on public.diagnosticos for each row execute function public.bloquear_plan_cerrado('plan_id');
create trigger ortodoncia_plan_cerrado before insert or update on public.ortodoncia for each row execute function public.bloquear_plan_cerrado('plan_id');

-- Tocar las etapas o los ítems de un plan por aprobar o aprobado lo devuelve a borrador: lo aprobado es lo que se envía.
create function public.plan_vuelve_a_borrador() returns trigger
language plpgsql set search_path = '' as $$
declare plan uuid;
begin
  plan := case when tg_argv[0] = 'etapa_id' then (select e.plan_id from public.etapas e where e.id = (to_jsonb(new) ->> 'etapa_id')::uuid) else (to_jsonb(new) ->> 'plan_id')::uuid end;
  update public.planes set estado = 'borrador', aprobado_por = null, aprobado_en = null, confirmo_bajo_minimo = false
  where id = plan and estado in ('por_aprobar', 'aprobado');
  return null;
end
$$;
create trigger etapas_vuelve_a_borrador after insert or update on public.etapas for each row execute function public.plan_vuelve_a_borrador('plan_id');
create trigger items_vuelve_a_borrador after insert or update on public.items for each row execute function public.plan_vuelve_a_borrador('etapa_id');

-- Versión nueva de un plan ya enviado: copia todo a un plan en borrador con version + 1. Si ya existe, devuelve esa (no se duplican).
-- Corre con los permisos de quien llama: solo copia planes de su clínica.
create function public.nueva_version(plan_id uuid) returns uuid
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
  select * into p from public.planes where id = origen and borrado_en is null;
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
revoke execute on function public.nueva_version(uuid) from public, anon;
grant execute on function public.nueva_version(uuid) to authenticated;
