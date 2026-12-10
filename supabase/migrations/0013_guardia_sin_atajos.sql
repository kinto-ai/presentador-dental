-- Ronda de arreglos 2 del Bloque 3: guardia de aprobación sin atajos (no se edita la 0012, ya está en el remoto).

-- 1. Diagnósticos y ortodoncia no cambian de plan (mismo patrón que ítems y etapas en la 0012): dejarían al plan de origen aprobado con menos contenido.
create function public.no_cambia_de_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.plan_id <> old.plan_id then raise exception 'Esta fila no se pasa a otro plan.'; end if;
  return new;
end
$$;
create trigger diagnosticos_no_cambian_de_plan before update on public.diagnosticos for each row execute function public.no_cambia_de_plan();
create trigger ortodoncia_no_cambia_de_plan before update on public.ortodoncia for each row execute function public.no_cambia_de_plan();

-- 2. La variable de sesión 'presentador.interno' (que cualquiera con SQL directo podía fijar para saltar la guardia) desaparece: la guardia
-- reconoce el UPDATE interno por pg_trigger_depth() > 1. nueva_version es una función, no un trigger: su INSERT a planes sí pasa por la guardia.
create or replace function public.planes_guardia() returns trigger
language plpgsql set search_path = '' as $$
declare
  cerrados text[] := array['enviado', 'aceptado', 'rechazado', 'vencido'];
  libres text[] := array['estado', 'aceptado_en', 'aceptado_archivo', 'borrado_en'];
  al_enviar text[] := array['estado', 'numero', 'token', 'enviado_en'];
  es_doc boolean;
  cambio_contenido boolean;
begin
  -- Sin sesión (migraciones, la base) no hay guardia. Tampoco para el UPDATE que hace plan_vuelve_a_borrador desde un trigger de contenido
  -- (profundidad de triggers mayor que 1): es el único UPDATE a planes que sale de otro trigger y no hay variable de sesión que se pueda fijar a mano.
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;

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

create or replace function public.plan_vuelve_a_borrador() returns trigger
language plpgsql set search_path = '' as $$
declare plan uuid;
begin
  if tg_op = 'UPDATE' and old is not distinct from new then return null; end if;
  plan := case when tg_argv[0] = 'etapa_id' then (select e.plan_id from public.etapas e where e.id = (to_jsonb(new) ->> 'etapa_id')::uuid) else (to_jsonb(new) ->> 'plan_id')::uuid end;
  update public.planes set
    contenido_version = contenido_version + 1,
    confirmo_bajo_minimo = false,
    estado = case when estado in ('por_aprobar', 'aprobado') then 'borrador' else estado end,
    aprobado_por = case when estado in ('por_aprobar', 'aprobado') then null else aprobado_por end,
    aprobado_en = case when estado in ('por_aprobar', 'aprobado') then null else aprobado_en end
  where id = plan and estado not in ('enviado', 'aceptado', 'rechazado', 'vencido');
  return null;
end
$$;
