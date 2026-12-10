-- planes_guardia: sale lo mismo que en 0026; solo suma una regla. Cambiar borrado_en (archivar o reactivar) en un plan ya enviado, aceptado, rechazado o vencido solo lo puede hacer un
-- doctor de la clínica: la pantalla ya no ofrece Archivar a la asistente en esos planes, y ahora tampoco lo permite la base. Borrador, por aprobar y aprobado quedan igual.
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
    -- Archivar o reactivar un plan ya enviado: solo un doctor (la asistente recibe este mensaje).
    if new.borrado_en is distinct from old.borrado_en and not public.es_doctor(new.clinica_id) then
      raise exception 'Solo un doctor puede archivar o reactivar un plan que ya se envió.';
    end if;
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
      -- Sin esto, una asistente archivaría un plan aprobado (permitido) y luego lo pasaría a enviado: quedaría un plan enviado y archivado sin un doctor.
      if new.borrado_en is not null then
        raise exception 'No se puede enviar un plan archivado. Reactívelo primero.';
      end if;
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
