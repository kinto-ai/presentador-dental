-- 0037: (1) el "estado" de varias casillas y (2) la rueda 360 que se enciende o se apaga a mano. Reglas de el sistema de referencia: regla y §2 (17-nov-2026).
-- ORDEN DE PUBLICACIÓN: esta migración va ANTES que el frontend. La pantalla y el PDF nuevos leen `diagnosticos.opciones` y la tabla `rueda_manual`; si la app nueva se publica sin ella, el diagnóstico y el documento fallan al leer.
-- Aditiva: la app ya publicada sigue leyendo y escribiendo `diagnosticos.opcion` (ver 1.) y no conoce la tabla de la rueda.

-- 1. Varias opciones por diagnóstico. `opciones` es la lista; `opcion` (la de antes) se queda como COPIA de la primera para la app publicada y para quien aún la lea,
--    y la mantiene un disparador: se puede quitar cuando ya no haya una app vieja corriendo. Lo guardado hasta hoy pasa de un valor a una lista de uno, sin perder nada.
alter table public.diagnosticos add column opciones text[] not null default '{}';
alter table public.diagnosticos add constraint diagnosticos_opciones_conocidas
  check (opciones <@ array['leve', 'moderado', 'severo', 'aceptable', 'no_aceptable', 'ok', 'deficiente', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico', 'corona', 'raiz', 'externo', 'interno']::text[]);

-- Sin los disparadores propios de la tabla: tocar estas filas no debe devolver un plan aprobado a borrador, ni chocar con la guardia de un plan ya enviado (mismo patrón de 0029 y 0036).
alter table public.diagnosticos disable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos disable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos disable trigger diagnosticos_bitacora; -- sin esto el registro quedaría sin usuario (la migración corre sin sesión)
update public.diagnosticos set opciones = array[opcion] where opcion is not null;
alter table public.diagnosticos enable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos enable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos enable trigger diagnosticos_bitacora;

-- Mantiene las dos columnas de acuerdo. Una app vieja que solo escribe `opcion` se convierte en una lista de uno; quien escribe `opciones` manda y `opcion` queda con la primera.
-- Se llama "a_..." para que corra ANTES de diagnosticos_opcion_valida (los disparadores del mismo momento corren por orden alfabético).
create function public.diagnosticos_sincroniza_opciones() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if cardinality(new.opciones) = 0 and new.opcion is not null then new.opciones := array[new.opcion]; end if;
  elsif new.opciones is not distinct from old.opciones and new.opcion is distinct from old.opcion then
    new.opciones := case when new.opcion is null then '{}'::text[] else array[new.opcion] end;
  end if;
  new.opcion := new.opciones[1];
  return new;
end
$$;
create trigger diagnosticos_a_opciones before insert or update on public.diagnosticos for each row execute function public.diagnosticos_sincroniza_opciones();

-- Cada opción guardada es una de las que su hallazgo permite, sin repetir. Varias a la vez solo en los hallazgos de "estado" de varias casillas (regla):
-- restauración, carilla, corona, onlay, puente, prótesis, implante y reabsorción de la raíz; en los demás, una sola. "En buen estado" (ok) no se combina con otra (§1.2: "OK" borra las demás).
-- Solo se revisa cuando cambia el hallazgo, las opciones o el nombre: editar una nota de un plan viejo no se frena por esto.
create or replace function public.diagnosticos_opcion_valida() returns trigger
language plpgsql set search_path = '' as $$
declare h public.hallazgos; o text;
begin
  if tg_op = 'UPDATE' and new.hallazgo_id = old.hallazgo_id and new.opciones is not distinct from old.opciones and new.nombre_libre is not distinct from old.nombre_libre then return new; end if;
  select * into h from public.hallazgos where id = new.hallazgo_id;
  foreach o in array new.opciones loop
    if not (o = any (h.opciones)) then raise exception 'Esa opción no corresponde a este hallazgo.'; end if;
  end loop;
  if (select count(distinct x) from unnest(new.opciones) as x) <> cardinality(new.opciones) then raise exception 'Una opción no se puede repetir.'; end if;
  if cardinality(new.opciones) > 1 and coalesce(h.dibujo, '') <> all (array['restauracion', 'carilla', 'corona', 'onlay', 'puente', 'protesis', 'implante', 'reabsorcion']) then
    raise exception 'Este hallazgo admite una sola opción.';
  end if;
  if 'ok' = any (new.opciones) and cardinality(new.opciones) > 1 then raise exception '"En buen estado" no se combina con otro estado.'; end if;
  if not h.libre and new.nombre_libre is not null then raise exception 'Solo el diagnóstico libre lleva un nombre propio.'; end if;
  return new;
end
$$;

-- 2. La rueda 360 a mano (regla). Una fila por plan, una columna por sector (los ocho de src/dentadura/mapa.ts):
--    vacío (null) = lo calcula la app según los hallazgos; true = encendido a mano; false = apagado a mano.
--    Lo tocado a mano manda hasta que se vuelve a tocar (y tocarlo de vuelta al valor que daría lo automático lo suelta, lo hace la app). A diferencia de el sistema de referencia, que nunca apaga
--    la rueda sola ni al borrar el hallazgo, aquí lo automático se sigue recalculando en los sectores que nadie tocó.
create table public.rueda_manual (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null unique,
  ausentes boolean, caries boolean, encias boolean, esmalte boolean, tratamientos boolean, oclusion boolean, posicion boolean, oscuras boolean,
  borrado_en timestamptz,
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id)
);
create index on public.rueda_manual (clinica_id);

create trigger rueda_manual_bitacora after insert or update on public.rueda_manual for each row execute function public.registrar_bitacora();
create trigger rueda_manual_borrar_suave before delete on public.rueda_manual for each row execute function public.borrar_suave();
alter table public.rueda_manual enable row level security;
create policy rueda_manual_ver on public.rueda_manual for select to authenticated using (public.es_miembro(clinica_id));
create policy rueda_manual_sumar on public.rueda_manual for insert to authenticated with check (public.es_miembro(clinica_id));
create policy rueda_manual_editar on public.rueda_manual for update to authenticated using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id));
revoke all on public.rueda_manual from anon, authenticated;
grant select, insert, update on public.rueda_manual to authenticated;
-- Como diagnósticos y ortodoncia: un plan enviado no se toca por dentro, no cambia de plan, y tocarla en un plan por aprobar o aprobado lo devuelve a borrador.
create trigger rueda_manual_plan_cerrado before insert or update on public.rueda_manual for each row execute function public.bloquear_plan_cerrado('plan_id');
create trigger rueda_manual_no_cambia_de_plan before update on public.rueda_manual for each row execute function public.no_cambia_de_plan();
create trigger rueda_manual_vuelve_a_borrador after insert or update on public.rueda_manual for each row execute function public.plan_vuelve_a_borrador('plan_id');

-- 3. Versionar un plan enviado copia las columnas una por una: sale lo mismo que en 0032, con `opciones` en vez de `opcion` y la rueda a mano.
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

  insert into public.planes (clinica_id, paciente_id, nombre, version, plan_anterior_id, vigencia_dias, descuento_nombre, descuento_tipo, descuento_valor, anexos_elegidos, texto_total, reporte, color_documento, fotos_formato, fotos_titulo)
  values (p.clinica_id, p.paciente_id, p.nombre, p.version + 1, origen, p.vigencia_dias, p.descuento_nombre, p.descuento_tipo, p.descuento_valor, p.anexos_elegidos, p.texto_total, p.reporte, p.color_documento, p.fotos_formato, p.fotos_titulo)
  returning id into nuevo;

  for e in select * from public.etapas where plan_id = origen and borrado_en is null order by orden loop
    insert into public.etapas (clinica_id, plan_id, orden, nombre, descripcion, descuento_nombre, descuento_tipo, descuento_valor)
    values (e.clinica_id, nuevo, e.orden, e.nombre, e.descripcion, e.descuento_nombre, e.descuento_tipo, e.descuento_valor)
    returning id into nueva_etapa;
    insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo, fecha_realizacion)
    select clinica_id, nueva_etapa, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo, fecha_realizacion
    from public.items where etapa_id = e.id and borrado_en is null;
  end loop;

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, nota_interna, opciones, nombre_libre, orden, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, nota_interna, opciones, nombre_libre, orden, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, cara_inferior, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, cara_inferior, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  -- Las fotos del paciente: filas nuevas que apuntan a los mismos archivos privados (el archivo no se copia; el plan enviado conserva su PDF con las fotos incrustadas).
  insert into public.plan_fotos (clinica_id, plan_id, casilla, ruta, descripcion)
  select clinica_id, nuevo, casilla, ruta, descripcion from public.plan_fotos where plan_id = origen and borrado_en is null;
  -- Los sectores de la rueda 360 tocados a mano.
  insert into public.rueda_manual (clinica_id, plan_id, ausentes, caries, encias, esmalte, tratamientos, oclusion, posicion, oscuras)
  select clinica_id, nuevo, ausentes, caries, encias, esmalte, tratamientos, oclusion, posicion, oscuras from public.rueda_manual where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;
