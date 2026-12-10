-- v1.1.1: qué anexos lleva cada plan, guardado en el plan (antes vivía solo en la pantalla: se perdía al recargar y otra persona abría el plan sin ver la elección).
-- anexos_elegidos: ids de la tabla `anexos` que lleva el documento. null = la elección por defecto de siempre (consentimiento si hay ortodoncia + opciones de pago);
-- un arreglo vacío = ninguno. Un id de un anexo archivado después se ignora al armar el documento (no hay clave foránea en un arreglo, y no hace falta).
-- Va bajo el mismo candado que el resto del contenido: planes_guardia lo cuenta como cambio de contenido (un plan por aprobar o aprobado vuelve a borrador y
-- sube contenido_version, para que el doctor apruebe lo que se envía) y, en uno enviado, la regla de "solo estado y borrado" ya lo rechaza sola.
alter table public.planes add column anexos_elegidos uuid[];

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

-- nueva_version: sale lo mismo que en 0019, más anexos_elegidos del plan de origen (la función copia las columnas una por una; sin esto la versión 2 volvería a la elección por defecto).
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

  insert into public.planes (clinica_id, paciente_id, nombre, version, plan_anterior_id, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor, anexos_elegidos)
  values (p.clinica_id, p.paciente_id, p.nombre, p.version + 1, origen, p.vigencia_dias, p.descuento_nombre, p.descuento_tipo, p.descuento_valor, p.anexos_elegidos)
  returning id into nuevo;

  for e in select * from public.etapas where plan_id = origen and borrado_en is null order by orden loop
    insert into public.etapas (clinica_id, plan_id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor)
    values (e.clinica_id, nuevo, e.orden, e.nombre, e.descripcion, e.descuento_nombre, e.descuento_tipo, e.descuento_valor)
    returning id into nueva_etapa;
    insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota)
    select clinica_id, nueva_etapa, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota
    from public.items where etapa_id = e.id and borrado_en is null;
  end loop;

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, nota_interna, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, nota_interna, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;
