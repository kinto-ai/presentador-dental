-- Bloque C (v1.1.0): lo que puede llevar cada línea del plan: descuento propio, nota para el paciente y, si no está en el catálogo, ninguna referencia a él.
-- Por qué: (1) la asistente arma el plan aunque el catálogo no tenga el servicio ("Valoración"), sin tocar el catálogo (ese cambio será del doctor);
-- (2) el descuento por línea evita el truco de armar una etapa solo para descontar; (3) la nota ("incluye 24 controles") es lo que el anexo de pago promete detallar.
-- El candado de aprobación no necesita cambios: los triggers de items (0010 y 0012) miran la fila entera, así que cambiar estas columnas en un plan
-- aprobado lo devuelve a borrador y en uno enviado se rechaza.

-- Una línea libre no apunta a un tratamiento. La clave foránea compuesta (tratamiento_id, clinica_id) no se revisa cuando una de las dos es null.
alter table public.items alter column tratamiento_id drop not null;
-- Ya lo garantiza `nombre not null check (btrim(nombre) <> '')`; se deja explícito para que quien lea la tabla vea que una línea libre se identifica por su nombre.
alter table public.items add constraint items_libre_con_nombre check (tratamiento_id is not null or btrim(nombre) <> '');

-- Mismas columnas y misma regla que las etapas y el plan (descuento_valido, 0009).
alter table public.items
  add column descuento_nombre text,
  add column descuento_tipo text check (descuento_tipo in ('porcentaje', 'monto')),
  add column descuento_valor int check (descuento_valor >= 0),
  add column nota text check (nota is null or (btrim(nota) <> '' and length(nota) <= 200));
alter table public.items add constraint items_descuento_completo check (public.descuento_valido(descuento_nombre, descuento_tipo, descuento_valor));

-- nueva_version: sale lo mismo que en 0018, más tratamiento_id null (ya lo copiaba tal cual), descuento y nota de cada línea.
-- Sin esto la versión 2 perdería el descuento y la nota de las líneas (la función copia las columnas una por una).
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
