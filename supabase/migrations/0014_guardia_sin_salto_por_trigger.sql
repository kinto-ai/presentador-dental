-- Ronda de arreglos 1 del Bloque 4: la guardia de planes ya no se salta por la profundidad de triggers (no se edita la 0013, ya está en el remoto).
-- Antes, cualquier UPDATE a planes que saliera de OTRO trigger (profundidad > 1) se saltaba la guardia. Ahora solo se salta sin sesión (auth.uid() nulo);
-- el UPDATE interno de plan_vuelve_a_borrador pasa por la guardia, que ya permite por su propia lógica el paso a borrador y borra la aprobación.

create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[] := array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'];
  al_enviar text[] := array['estado', 'numero', 'token', 'enviado_en'];
  es_doc boolean;
  cambio_contenido boolean;
  bump_interno boolean;
begin
  -- Solo sin sesión (migraciones, la base) no hay guardia. El UPDATE que hace plan_vuelve_a_borrador desde un trigger de contenido SÍ pasa por aquí:
  -- su cambio de estado a borrador lo valida la lógica de abajo, y lo único que necesita (subir la versión en 1) se acepta con `bump_interno`.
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
  -- Subir la versión en 1 solo lo hace un trigger (profundidad > 1); un UPDATE directo del cliente (profundidad 1) no la mueve.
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

-- Los usuarios de la app no necesitan crear tablas temporales.
revoke temporary on database postgres from public, anon, authenticated;
