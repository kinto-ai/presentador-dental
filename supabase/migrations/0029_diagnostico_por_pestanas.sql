-- GENERADO por scripts/cargar-catalogo.mjs desde la carpeta contenido/ y src/lib/valores.ts. No editar a mano: se vuelve a generar (mientras no esté aplicada en la nube).
-- Tanda 6: el diagnóstico por pestañas. SOLO aditiva: columnas y filas nuevas; lo que el código de antes lee sigue igual.

-- 1. Hallazgos: pestaña del diagnóstico, la opción que piden al marcarlos (grado, estado o ubicación, con sus valores) y el diagnóstico libre ("Otro").
--    pestana vacía = nunca se clasificó (la carga base lo clasifica una sola vez). La clave de dibujo es corta y fija: el dibujo no depende del nombre.
alter table public.hallazgos
  add column pestana text check (pestana in ('caries_fracturas', 'encias_hueso', 'endodoncia', 'ausentes_implantes', 'operatoria_color', 'rehabilitacion', 'ortodoncia_rostro_atm', 'otro')),
  add column opcion_tipo text check (opcion_tipo in ('grado', 'estado', 'ubicacion')),
  add column opciones text[] not null default '{}' check (opciones <@ array['leve', 'moderado', 'severo', 'aceptable', 'no_aceptable', 'ok', 'deficiente', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico', 'corona', 'raiz', 'externo', 'interno']::text[]),
  add column libre boolean not null default false,
  add column dientes_opcionales boolean not null default false,
  add column caras_opcionales boolean not null default false,
  add constraint hallazgos_opcionales_con_uso check ((not dientes_opcionales or usa_dientes) and (not caras_opcionales or usa_caras)),
  add constraint hallazgos_opcion_completa check ((opcion_tipo is null) = (cardinality(opciones) = 0)),
  add constraint hallazgos_dibujo_corto check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');

alter table public.tratamientos add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');
alter table public.valores add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');
-- La línea del plan guarda su propia clave (como guarda su precio y su nombre): lo que cambie el catálogo después no mueve este plan.
alter table public.items add column dibujo text check (dibujo is null or dibujo ~ '^[a-z][a-z0-9_]{0,23}$');

-- 2. Diagnósticos: la opción elegida, el nombre libre y el orden de la lista (se guarda; antes salía por fecha de creación).
alter table public.diagnosticos
  add column opcion text,
  add column nombre_libre text check (nombre_libre is null or (btrim(nombre_libre) <> '' and length(nombre_libre) <= 120)),
  add column orden int;

-- Los diagnósticos que ya existían conservan su orden de antes (por fecha de creación). Sin los disparadores propios de la tabla: tocar estas filas no debe
-- devolver ningún plan aprobado a borrador, subir su versión de contenido, ni chocar con la guardia de un plan ya enviado. Se apagan y se prenden por su
-- nombre dentro de esta misma transacción (solo pide ser dueño de la tabla; si algo falla, la transacción entera se deshace y quedan prendidos).
alter table public.diagnosticos disable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos disable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos disable trigger diagnosticos_bitacora;
update public.diagnosticos d set orden = r.n
from (select id, row_number() over (partition by plan_id order by creado_en, id) as n from public.diagnosticos) r
where r.id = d.id;
alter table public.diagnosticos enable trigger diagnosticos_vuelve_a_borrador;
alter table public.diagnosticos enable trigger diagnosticos_plan_cerrado;
alter table public.diagnosticos enable trigger diagnosticos_bitacora;
alter table public.diagnosticos alter column orden set not null, add constraint diagnosticos_orden_positivo check (orden >= 1);

-- Un diagnóstico nuevo va al final de su plan si no trae orden.
create function public.diagnosticos_orden_inicial() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.orden is null then
    select coalesce(max(orden), 0) + 1 into new.orden from public.diagnosticos where plan_id = new.plan_id and borrado_en is null;
  end if;
  return new;
end
$$;
create trigger diagnosticos_orden before insert on public.diagnosticos for each row execute function public.diagnosticos_orden_inicial();

-- La opción guardada es una de las que su hallazgo permite (o ninguna); solo el diagnóstico libre puede llevar un nombre propio.
-- La base NO exige el nombre del libre: la versión 1.3.0 de la app (que sigue corriendo un tiempo contra esta base) inserta "Otro diagnóstico" sin él; la pantalla nueva sí lo pide.
-- Solo se revisa cuando cambia el hallazgo, la opción o el nombre: editar una nota de un plan viejo no se frena por esto.
create function public.diagnosticos_opcion_valida() returns trigger
language plpgsql set search_path = '' as $$
declare h public.hallazgos;
begin
  if tg_op = 'UPDATE' and new.hallazgo_id = old.hallazgo_id and new.opcion is not distinct from old.opcion and new.nombre_libre is not distinct from old.nombre_libre then return new; end if;
  select * into h from public.hallazgos where id = new.hallazgo_id;
  if new.opcion is not null and not (new.opcion = any (h.opciones)) then raise exception 'Esa opción no corresponde a este hallazgo.'; end if;
  if not h.libre and new.nombre_libre is not null then raise exception 'Solo el diagnóstico libre lleva un nombre propio.'; end if;
  return new;
end
$$;
create trigger diagnosticos_opcion_valida before insert or update on public.diagnosticos for each row execute function public.diagnosticos_opcion_valida();

-- Reordenar es una sola operación: la lista tiene que ser exactamente la del plan (ni una de más ni una de menos) o no se guarda nada.
-- Corre con los permisos de quien llama: la asistente y el doctor reordenan; un plan enviado se rechaza por su guardia de siempre.
create function public.reordenar_diagnosticos(plan uuid, ids uuid[]) returns void
language plpgsql set search_path = '' as $$
begin
  if (select array_agg(id order by id) from public.diagnosticos where plan_id = plan and borrado_en is null)
     is distinct from (select array_agg(i order by i) from unnest(ids) as i) then
    raise exception 'La lista no coincide con el diagnóstico de este plan.';
  end if;
  update public.diagnosticos d set orden = p.n::int
  from unnest(ids) with ordinality as p (id, n)
  where d.id = p.id and d.plan_id = plan and d.orden is distinct from p.n::int;
end
$$;
revoke execute on function public.reordenar_diagnosticos(uuid, uuid[]) from public, anon;
grant execute on function public.reordenar_diagnosticos(uuid, uuid[]) to authenticated;

-- 3. Ortodoncia: parte inferior de la cara y dolor de los músculos de la cara (el resto de las listas no cambia).
alter table public.ortodoncia add column cara_inferior text check (cara_inferior in ('corta', 'alargada'));
alter table public.ortodoncia drop constraint ortodoncia_atm_check;
alter table public.ortodoncia add constraint ortodoncia_atm_check check (atm <@ array['bruxismo', 'chasquido', 'dolor', 'apertura_limitada', 'dolor_muscular']);

-- 4. Versionar un plan enviado copia las columnas una por una: sale lo mismo que en 0022, más opción, nombre libre, orden, cara inferior y la clave de dibujo de cada línea.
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
    insert into public.items (clinica_id, etapa_id, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo)
    select clinica_id, nueva_etapa, tratamiento_id, nombre, unidad, precio, cantidad, dientes, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, nota, dibujo
    from public.items where etapa_id = e.id and borrado_en is null;
  end loop;

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, cara_inferior, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, cara_inferior, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;

-- 5. El catálogo base (versión con pestaña, opción y clave de dibujo). Es SOLO para una clínica nueva: en una que ya tiene catálogo y renombró algo, crearía duplicados. Las clínicas existentes se actualizan con public.actualizar_catalogo_existente.
create or replace function public.cargar_catalogo_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $carga$
declare c uuid := clinica;
begin
  -- Tabla común del Colegio: solo agrega las que faltan (la actualización de valores es de catalogo.sql, que se corre a mano).
  insert into public.tarifas_colegio (codigo, descripcion, unidad, minimo, vigente_desde, fuente) values
    ('1.1', 'Consulta diagnóstica (4 rx, 2 modelos, odontograma)', 'unidad', 48000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.2', 'Consulta odontológica específica', 'unidad', 36000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.3', 'Consulta post tratamiento', 'unidad', 35000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.4', 'Fotografía digital intraorales y extraorales', 'unidad', 26000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.5', 'Consulta de emergencia', 'unidad', 92000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.6', 'Consulta primera vez (virtual)', 'unidad', 33000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('1.7', 'Escaneo digital', 'unidad', 40000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.1', 'Radiografía convencional o digital', 'unidad', 19000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.2', 'Radiografía oclusal', 'unidad', 17000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.3', 'Radiografía panorámica', 'unidad', 26000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.4', 'Radiografía cefalométrica', 'unidad', 26000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.5', 'Estudio de ortodoncia', 'unidad', 62000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.6', 'Estudio de ortodoncia digital', 'unidad', 66000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.7', 'Tomografía computarizada Cone Beam sextante', 'unidad', 41000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.8', 'Tomografía computarizada Cone Beam 1 arcada', 'arcada', 51000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.9', 'Tomografía computarizada Cone Beam 2 arcadas', 'unidad', 71000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('2.10', 'Informe radiológico', 'unidad', 42000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.1', 'Amalgama simple', 'diente', 33000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.2', 'Amalgama compleja', 'diente', 48000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.3', 'Resina simple', 'diente', 43000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.4', 'Resina compleja', 'diente', 61000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.5', 'Resina reconstrucción de ángulo', 'diente', 54000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.6', 'Resina cervical', 'diente', 43000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.7', 'Carilla resina (directa)', 'diente', 82000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.8', 'Carilla resina (indirecta)', 'diente', 108000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.9', 'Temporización simple (ZOE, IV, otros)', 'diente', 27000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.10', 'Temporización compleja (ZOE, IV, otros)', 'diente', 40000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.11', 'Reconstrucción por fractura en resina', 'diente', 63000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('3.12', 'Ajuste oclusal', 'unidad', 29000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.1', 'Endodoncia anteriores y retratamiento (uniradiculares)', 'diente', 71000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.2', 'Endodoncia premolares y retratamiento (birradiculares)', 'diente', 91000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.3', 'Endodoncia molares y retratamiento (multiradiculares)', 'diente', 163000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.4', 'Pulpotomía', 'diente', 44000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.5', 'Pulpectomía', 'diente', 63000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.6', 'Extirpación pulpar', 'diente', 44000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.7', 'Apicectomía y retrobturación', 'diente', 133000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.1', 'Corona metálica semi-precioso', 'diente', 209000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.2', 'Corona metálica no precioso', 'diente', 199000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.3', 'Corona metal-porcelana semi-precioso', 'diente', 238000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.4', 'Corona metal-porcelana no precioso', 'diente', 211000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.5', 'Corona zirconio y/o porcelana', 'diente', 229000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.6', 'Atache de precisión y corona', 'diente', 284000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.7', 'Remoción de corona', 'diente', 40000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.8', 'Laminado zirconio y/o porcelana', 'diente', 222000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.9', 'Incrustaciones metal semi-precioso', 'diente', 211000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.10', 'Incrustaciones metal no precioso', 'diente', 187000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.11', 'Incrustaciones zirconio y/o porcelana', 'diente', 224000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.1.ESC', 'Impresión con escáner (la tabla no le pone código)', 'unidad', 32000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.2.1', 'Endoposte prefabricado y muñón', 'diente', 85000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.2.2', 'Remoción de endoposte', 'diente', 56000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.3.1', 'Corona provisional en acrílico o policarbonato por unidad', 'diente', 48000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.1.3.3', 'Corona provisional de acrílico reforzado con resina', 'diente', 56000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.1.1', 'Prótesis parcial removible acrílica', 'arcada', 206000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.1.2', 'Prótesis parcial removible acrílica inmediata', 'arcada', 151000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.1.3', 'Prótesis parcial removible flexible', 'arcada', 202000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.1.4', 'Prótesis parcial removible metálica (cromo-cobalto)', 'arcada', 294000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.2.1', 'Prótesis total removible acrílico', 'arcada', 221000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.2.2', 'Prótesis total removible acrílico base metálica', 'arcada', 240000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.2.3', 'Prótesis total removible inmediata', 'arcada', 158000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.3.1', 'Reparación de prótesis: agregar diente', 'unidad', 39000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.3.2', 'Reparación de prótesis: agregar retenedor', 'unidad', 73000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.3.3', 'Reparación de prótesis: soldadura metálica', 'unidad', 73000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.3.4', 'Reparación de prótesis: rebasado autocurado', 'unidad', 63000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('5.2.3.5', 'Reparación de prótesis: rebasado termocurado', 'unidad', 131000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.1', 'Cirugía de colocación de implante dental', 'diente', 457000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.2', 'Cirugía segunda fase del implante', 'diente', 39000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.3', 'Guía quirúrgica computarizada para colocación de implante', 'unidad', 216000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.4', 'Colocación de mini implantes', 'diente', 321000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.5', 'Sobredentadura sobre implantes con dos ataches', 'arcada', 652000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.6', 'Corona implantosoportada metal porcelana + poste maquinado', 'diente', 444000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.7', 'Corona implantosoportada zirconio y/o porcelana + poste maquinado', 'diente', 472000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.8', 'Corona implantosoportada metal porcelana + poste prefabricado', 'diente', 471000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.9', 'Corona implantosoportada zirconio y/o porcelana + poste prefabricado', 'diente', 473000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.10', 'Corona implantosoportada metal porcelana + poste colado', 'diente', 507000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.11', 'Corona implantosoportada zirconio y/o porcelana + poste colado', 'diente', 427000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.12', 'Póntico de implante metal porcelana', 'diente', 218000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.13', 'Póntico de implante zirconio y/o solo porcelana', 'diente', 245000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.14', 'Provisional de corona implantosoportada', 'diente', 147000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.15', 'Prótesis implantosoportada barra híbrida (fresada o colada) + prótesis acrílica', 'arcada', 1816000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.16', 'Prótesis implantosoportada barra zirconio + porcelana / super estructura (zirconio fresado)', 'arcada', 3944000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('6.17', 'Prótesis implantosoportada metal porcelana (fresada o colada)', 'arcada', 1634000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('7.1', 'Limpieza profiláctica + flúor + IFO (no incluye raspado)', 'unidad', 37000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('7.3', 'Limpieza profiláctica + flúor + IFO + raspado ultrasónico o manual', 'unidad', 50000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('7.4', 'Sellante de fosas y fisuras', 'diente', 31000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('8.1', 'Motivación y adaptación', 'unidad', 33000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('8.2', 'Corona de acero cromado', 'diente', 59000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('8.3', 'Corona de resina', 'diente', 68000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('8.4', 'Mantenedor de espacio unilateral', 'unidad', 105000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('8.5', 'Mantenedor de espacio bilateral', 'unidad', 112000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('9.1', 'Diagnóstico periodontal (índice de sangrado, índice de placa bacteriana y periodontograma)', 'unidad', 36000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('9.2', 'Raspado ultrasónico o manual (por sesión)', 'unidad', 47000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('9.3', 'Cirugía periodontal (cuadrante, sector, sesión)', 'unidad', 135000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('9.4', 'Curetaje', 'unidad', 47000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.1', 'Control mensual de ortodoncia metálica (tratamiento terminado a 24 meses)', 'unidad', 36000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.2', 'Control mensual de ortodoncia estética (tratamiento terminado a 24 meses)', 'unidad', 44000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.3', 'Reposición de brackets metálico', 'diente', 18000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.4', 'Reposición de brackets estético', 'diente', 33000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.5', 'Cita de remoción de ortodoncia', 'unidad', 93000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.6', 'Retenedor de ortodoncia fijo (incluye las 2 arcadas)', 'unidad', 87000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.7', 'Retenedor de ortodoncia removible (incluye las 2 arcadas)', 'unidad', 100000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.8', 'Ortodoncia aditamento fijo', 'unidad', 93000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.9', 'Ortodoncia aditamento removible', 'unidad', 101000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.10', 'Cita de colocación de ortodoncia metálica (prima)', 'unidad', 220000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.11', 'Cita de colocación de ortodoncia estéticos (prima)', 'unidad', 347000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.12', 'Colocación de ortodoncia invisible (12 alineadores) (8 citas)', 'cuotas', 580541, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.13', 'Colocación de ortodoncia invisible (hasta 25 alineadores) (15 citas)', 'cuotas', 1141540, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('11.1', 'Blanqueamiento fundas en casa', 'unidad', 133000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('11.2', 'Blanqueamiento en sillón dental', 'unidad', 134000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('11.3', 'Blanqueamiento interno (pieza no vital) (incluye 2 citas)', 'unidad', 101000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('11.4', 'Blanqueamiento mixto', 'unidad', 178000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.1', 'Exodoncia simple', 'diente', 40000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.2', 'Exodoncia compleja', 'diente', 57000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.3', 'Exodoncia preservación de hueso', 'diente', 164000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.4', 'Exodoncia diente temporal', 'diente', 40000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.5', 'Reimplante por traumatismo', 'diente', 110000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.6', 'Biopsia incisional', 'unidad', 119000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.7', 'Incisión y drenaje de abscesos', 'unidad', 38000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.8', 'Alargamiento de corona', 'unidad', 103000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.9', 'Gingivoplastía', 'unidad', 101000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.10', 'Frenectomía', 'unidad', 99000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.11', 'Regularización ósea simple', 'unidad', 77000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.12', 'Regularización ósea guiada', 'unidad', 278000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.13', 'Sutura heridas mucosa oral', 'unidad', 43000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.14', 'Tratamiento de alveolitis por cita', 'unidad', 32000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.15', 'Exposición quirúrgica de diente retenido + botón de ortodoncia', 'diente', 63000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.16', 'Cirugía de terceras molares impactadas o semi-erupcionadas en malposición', 'diente', 112000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.17', 'Exposición quirúrgica de diente retenido (ventana quirúrgica)', 'diente', 57000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.18', 'Regeneración ósea (0.5 cc de hueso)', 'unidad', 299000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.19', 'Enucleación', 'unidad', 109000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.20', 'Cirugía de diente retenido', 'diente', 109000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.21', 'Remoción de cuerpo extraño', 'unidad', 100000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.22', 'Cirugía de torus', 'unidad', 145000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.23', 'Cirugía de diente supernumerario', 'diente', 109000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.24', 'Remoción de tumores benignos (fibroma, papilomas), no incluye biopsia', 'unidad', 109000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('12.25', 'Cirugía de opercubectomía', 'unidad', 54000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('13.1', 'Plano de mordida miorrelajante', 'unidad', 122000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('13.2', 'Plano de mordida acrílico termocurado', 'unidad', 115000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('13.3', 'Peritaje completo', 'unidad', 237000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('13.4', 'Ferulización', 'unidad', 86000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.1E', 'Endodoncia simple anteriores (uniradiculares), con equipo especializado', 'diente', 91000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.2E', 'Endodoncia simple premolares (birradiculares), con equipo especializado', 'diente', 113000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.3E', 'Endodoncia simple molares (multiradiculares), con equipo especializado', 'diente', 180000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.4E', 'Retratamiento, con equipo especializado', 'diente', 182000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.5E', 'Pulpotomía, con equipo especializado', 'diente', 51000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.6E', 'Pulpectomía, con equipo especializado', 'diente', 78000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.7E', 'Extirpación pulpar, con equipo especializado', 'diente', 76000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('4.8E', 'Apicectomía y retrobturación, con equipo especializado', 'diente', 141000, '2025-01-30', 'La Gaceta N° 232 (10-dic-2024) y N° 19 (30-ene-2025); colegiodentistas.org/wp-content/uploads/2025/01/TARIFAS-MINIMAS-GACETA-ENE-2025-1.pdf'),
    ('10.10+24x10.1', 'Ortodoncia metálica completa, suma de la instalación (10.10) más 24 controles mensuales (10.1)', 'cuotas', 1084000, '2025-01-30', 'suma de líneas oficiales, a confirmar con el Dr.'),
    ('10.11+24x10.2', 'Ortodoncia estética completa, suma de la instalación (10.11) más 24 controles mensuales (10.2)', 'cuotas', 1403000, '2025-01-30', 'suma de líneas oficiales, a confirmar con el Dr.')
  on conflict (codigo) do nothing;

  -- "where not exists" por nombre aunque esté borrado: lo que la clínica borró no se vuelve a crear.
  insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  select c, v.grupo, v.nombre, v.usa_dientes, v.usa_caras, v.texto, v.pestana, v.opcion_tipo, v.opciones, v.dibujo, v.libre, v.dientes_opcionales, v.caras_opcionales from (values
    ('Dientes', 'Caries', true, true, 'La caries es una zona del diente que se ha ido debilitando por las bacterias de la boca y los azúcares de la comida. Empieza en la capa externa y, si no se atiende, puede avanzar hacia el interior del diente y llegar al nervio. En sus etapas iniciales muchas veces no duele, por eso se detecta en la revisión. Entre más temprano se trate, más sencillo suele ser el tratamiento y más del diente natural se conserva.', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Dientes', 'Mancha blanca (caries incipiente)', true, true, 'Una mancha blanca y opaca sobre el diente indica que el esmalte perdió minerales, y es el primer aviso de una posible caries. En esta etapa el diente todavía no tiene hueco, y en algunos casos se puede reforzar con una buena higiene, flúor y cambios en la alimentación, siempre con seguimiento del dentista. Si se ignora, la zona puede seguir debilitándose hasta formar una caries que requiera arreglo. Es común verla alrededor de los brackets.', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Restauración filtrada o en mal estado', true, true, 'Una restauración es el material con el que se arregló un diente antes, como una resina o una amalgama. Con los años puede desgastarse, quebrarse o despegarse en los bordes. Por esos espacios pueden entrar bacterias y producir una nueva caries debajo, aunque desde afuera no se note. Por eso el dentista revisa su estado en cada control. Según lo que se encuentre, puede bastar con pulirla o arreglarla, o puede ser mejor cambiarla por una nueva.', 'operatoria_color'::text, null::text, '{}'::text[], 'restauracion_mala', false, false, false),
    ('Dientes', 'Diente fracturado o fisurado', true, true, 'Un diente puede quebrarse por un golpe, por morder algo duro o por el desgaste de muchos años. A veces se pierde un pedazo visible y otras veces solo hay una fisura fina que casi no se ve, pero que molesta al masticar o con el frío y el calor. Lo que corresponde hacer depende de qué tan profunda sea la fractura y de si llegó al nervio. Conviene revisarlo pronto para evitar que se agrande.', 'caries_fracturas'::text, 'ubicacion', array['corona', 'raiz']::text[], 'fractura', false, false, true),
    ('Dientes', 'Desgaste dental', true, true, 'El desgaste dental es la pérdida lenta del esmalte, la capa dura que protege el diente. Puede deberse a apretar o rechinar los dientes, a una mordida que no encaja bien, a cepillarse con mucha fuerza o a bebidas y alimentos ácidos. Al adelgazarse el esmalte, los dientes pueden verse más cortos, más amarillos o volverse sensibles. El dentista identifica la causa, porque tratar solo el desgaste sin atender el motivo hace que vuelva a ocurrir.', 'caries_fracturas'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'desgaste', false, false, true),
    ('Dientes', 'Desgaste en el cuello del diente', true, false, 'Es una pequeña muesca o ranura cerca de la encía, justo donde el diente se une con ella. Suele aparecer por cepillarse con demasiada fuerza, por tensión al morder o por la acidez de ciertos alimentos. Muchas personas la notan porque el diente se pone sensible al aire frío o a las bebidas heladas. Si es pequeña, puede cubrirse con un material del color del diente, y siempre se revisa la causa para que no avance.', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Sensibilidad dental', true, false, 'La sensibilidad es un dolor corto y agudo al tomar algo frío, caliente o dulce, o al respirar aire frío. Ocurre cuando la dentina, la capa que está debajo del esmalte, queda expuesta y deja pasar el estímulo hacia el nervio. Sus causas son varias, como el desgaste, una encía retraída, una caries o una fisura. Por eso el dentista busca primero el origen, y según el caso recomienda pastas especiales, flúor u otro tratamiento.', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Cambio de color del diente', true, false, 'Los dientes pueden oscurecerse o mancharse por el café, el té, el tabaco, ciertos medicamentos, un golpe antiguo o un nervio que dejó de estar sano. Cuando una mancha afecta a todos los dientes, el origen suele ser externo o de la edad. Cuando cambia un solo diente, conviene revisarlo, porque puede indicar un problema por dentro. Según la causa existen distintas opciones para devolver un color más parejo.', 'operatoria_color'::text, null::text, '{}'::text[], 'color', false, false, false),
    ('Dientes', 'Nervio inflamado (pulpitis)', true, false, 'En el centro de cada diente está la pulpa, donde viven el nervio y los vasos sanguíneos. Cuando una caries profunda, una fractura o un golpe llegan hasta ella, se inflama y puede doler mucho, sobre todo con lo caliente o lo frío, o por la noche. Si la inflamación es leve, a veces el diente se recupera al retirar la causa. Si es más avanzada, suele necesitar un tratamiento de conductos para salvar el diente.', 'endodoncia'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Nervio sin vida (necrosis pulpar)', true, false, 'Ocurre cuando el nervio del diente deja de estar vivo, por una caries muy profunda o por un golpe. A veces avisa con un dolor fuerte que luego desaparece, y otras veces no duele nada, pero el diente puede oscurecerse. Aunque no moleste, las bacterias que quedan dentro pueden causar una infección. Por eso se recomienda tratarlo, normalmente con una endodoncia, que limpia el interior y permite conservar el diente en la boca.', 'endodoncia'::text, null::text, '{}'::text[], 'necrosis', false, false, false),
    ('Dientes', 'Infección en la raíz (absceso)', true, false, 'Un absceso es una acumulación de pus que se forma en la punta de la raíz de un diente cuando las bacterias del interior llegan al hueso que lo rodea. Puede causar dolor al masticar, hinchazón, un granito en la encía o mal sabor de boca, y a veces no da ninguna señal. Es una infección que no se quita sola, por lo que necesita atención del dentista, quien indicará el tratamiento adecuado para su caso.', 'endodoncia'::text, null::text, '{}'::text[], 'lesion_apical', false, false, false),
    ('Dientes', 'Diente con tratamiento de nervio previo', true, false, 'Es un diente al que ya se le hizo una endodoncia, es decir, se le limpió el interior y se rellenó. Estos dientes pueden durar muchos años, pero quedan más frágiles porque pierden parte de su estructura, y con el tiempo pueden quebrarse. Por eso el dentista revisa con radiografías que el tratamiento siga en buen estado y, en muchos casos, recomienda protegerlos con una restauración fuerte o una corona.', 'endodoncia'::text, 'estado', array['aceptable', 'no_aceptable']::text[], 'conductos', false, false, false),
    ('Dientes', 'Raíz remanente', true, false, 'Se llama así a lo que queda de un diente cuando la corona, la parte visible, se destruyó por una caries grande o una fractura y solo permanece la raíz dentro del hueso. Aunque no duela, puede infectarse y afectar el hueso y las encías vecinas. Dependiendo de cuánto diente queda y de su estado, el dentista evaluará si se puede reconstruir o si es mejor retirarla.', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Diente con movilidad', true, false, 'Los dientes están firmes porque el hueso y las encías los sostienen. Si un diente se mueve, es señal de que ese soporte se ha debilitado. Las causas más comunes son una enfermedad de las encías, un golpe, apretar mucho los dientes o una mordida que lo carga de más. Mientras más temprano se revise, más posibilidades hay de estabilizarlo. El dentista determina la causa y define si el diente puede conservarse.', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, false, false),
    ('Dientes', 'Corona o puente en mal estado', true, false, 'Las coronas y los puentes son piezas fabricadas que cubren o reemplazan dientes. Con los años pueden aflojarse, quebrarse, desajustarse en el borde o dejar pasar bacterias hacia el diente que cubren. Algunas veces se nota a simple vista y otras solo se ve en una radiografía. Si el diente de abajo sigue sano, a veces se puede reparar o rehacer la pieza. Si está dañado, será necesario atenderlo primero.', 'rehabilitacion'::text, null::text, '{}'::text[], 'corona_mala', false, false, false),
    ('Dientes', 'Caries en diente de leche', true, true, 'Los dientes de leche también se dañan con caries, y avanzan más rápido porque su esmalte es más delgado. Es importante atenderlos aunque se vayan a caer, porque guardan el lugar de los dientes permanentes y permiten masticar y hablar bien. Una caries sin tratar puede doler e infectarse, y afectar al diente definitivo que viene debajo. El tratamiento se adapta a la edad del niño o la niña y se hace con calma.', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Ausencias y espacios', 'Diente ausente', true, false, 'Cuando falta un diente, los vecinos tienden a inclinarse hacia el espacio y el diente de enfrente puede salirse de su posición. Con el tiempo cambia la forma de morder, se acumula más comida y el hueso de esa zona se va reduciendo. Además puede afectar la masticación, el habla y la apariencia de la sonrisa. Existen distintas formas de reponerlo, como implantes, puentes o prótesis, y el dentista le explicará las que se ajusten a su caso.', 'ausentes_implantes'::text, null::text, '{}'::text[], 'ausente', false, false, false),
    ('Ausencias y espacios', 'Diente retenido o impactado', true, false, 'Un diente retenido es el que no logró salir a su lugar en la boca y se quedó dentro del hueso o de la encía, a menudo porque no tuvo espacio o creció en mala posición. A veces no da molestias, pero puede empujar a los dientes vecinos, causar quistes o infecciones. Se detecta con radiografías. Según el caso, el dentista puede recomendar vigilarlo, ayudarlo a salir con ortodoncia o retirarlo con una cirugía.', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado', false, false, false),
    ('Ausencias y espacios', 'Tercer molar (muela del juicio)', true, false, 'Las muelas del juicio son los últimos dientes en salir, generalmente entre los 17 y los 25 años. Muchas veces no hay suficiente espacio y salen inclinadas, a medias o quedan debajo de la encía. Eso puede causar dolor, infecciones en la encía de alrededor, caries en la muela vecina o apiñamiento. No todas se deben retirar, y la radiografía ayuda al dentista a decidir si conviene hacerlo en su caso.', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Ausencias y espacios', 'Diente de más (supernumerario)', true, false, 'Algunas personas tienen uno o más dientes adicionales a los 32 que tiene una boca de adulto. Pueden verse en la boca o estar escondidos dentro del hueso, y se descubren casi siempre con una radiografía. Pueden desordenar los demás dientes, impedir que un diente normal salga o dejar espacios. Según su posición y las molestias que cause, el dentista valorará si es mejor observarlo o retirarlo.', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Encías', 'Placa y sarro', true, false, 'La placa es una capa pegajosa de bacterias que se forma todo el tiempo sobre los dientes. Si no se retira con el cepillado y el hilo dental, se endurece y se convierte en sarro, que ya no se quita en casa. El sarro irrita las encías, favorece el mal aliento y facilita la caries. Se elimina en el consultorio con una limpieza profesional, y la higiene diaria ayuda a que se acumule más lentamente.', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Encías', 'Gingivitis', true, false, 'La gingivitis es la inflamación de la encía, causada por la placa bacteriana que se acumula en el borde de los dientes. Se nota porque las encías están rojas, hinchadas o sangran al cepillarse o usar hilo dental. Es la etapa inicial de la enfermedad de las encías y, por lo general, se puede revertir con una limpieza profesional y buenos hábitos de higiene en casa. Si no se atiende, puede avanzar a una forma más seria.', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Encías', 'Periodontitis', true, false, 'La periodontitis es una enfermedad de las encías que ya afecta el hueso y los tejidos que sostienen los dientes. Entre la encía y el diente se forman bolsas donde se acumulan bacterias. Puede dar mal aliento, sangrado, encías retraídas y dientes que se mueven, aunque a veces avanza sin dolor. No se cura del todo, pero con tratamiento y control constante se puede detener su avance. Mientras antes se atienda, mejor se conserva el soporte de los dientes.', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'hueso', false, true, false),
    ('Encías', 'Recesión de encía', true, false, 'Es cuando la encía se retira hacia atrás y deja expuesta una parte de la raíz del diente. Puede verse como si el diente fuera más largo, y muchas veces produce sensibilidad. Se asocia con un cepillado muy fuerte, enfermedad de las encías, apretar los dientes, dientes mal alineados o encías muy delgadas. El tratamiento depende de la causa y de cuánta encía se perdió, y puede incluir cambios de hábitos, cuidado de la zona o cirugía.', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'recesion', false, false, false),
    ('Encías', 'Sonrisa gingival', false, false, 'Se habla de sonrisa gingival cuando al sonreír se ve una cantidad grande de encía sobre los dientes superiores. Puede deberse a que los dientes quedaron cortos por el tipo de erupción, a un labio superior que sube mucho o a la posición de los huesos de la cara. Muchas personas la consideran parte de su sonrisa, y para otras es algo que quisieran cambiar. Existen varias opciones y el dentista le explicará cuál se ajusta a su caso.', 'encias_hueso'::text, null::text, '{}'::text[], 'sonrisa_gingival', false, false, false),
    ('Mordida y alineación', 'Apiñamiento dental', false, false, 'El apiñamiento ocurre cuando no hay espacio suficiente en los huesos para que todos los dientes queden bien alineados, por lo que se encuentran montados o girados unos sobre otros. Además de la apariencia, dificulta la limpieza, porque la placa se acumula en lugares donde el cepillo no llega, y eso favorece las caries y los problemas de encías. La ortodoncia es la forma habitual de ordenar los dientes, y el tipo de aparato depende de cada caso.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Espacios entre dientes (diastema)', false, false, 'Un diastema es un espacio entre dos dientes, y es más común verlo entre los dos dientes frontales de arriba. Puede deberse a dientes pequeños en relación con el hueso, a un frenillo grueso, a un hábito como empujar con la lengua o a la pérdida de algún diente. En muchos casos no representa un problema de salud, sino de gusto personal. Se puede cerrar con ortodoncia o con restauraciones, según la causa.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Diente rotado (giroversión)', true, false, 'Se llama giroversión cuando un diente está girado sobre su propio eje, de modo que se ve de lado o torcido en lugar de mirar de frente. Suele ser por falta de espacio, por la salida tardía de un diente o por un hábito. Además de la estética, puede dificultar la limpieza y afectar la mordida. La ortodoncia es el tratamiento que permite girarlo hasta su posición, y en algunos casos requiere sostenerlo después con un retenedor.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Maloclusión Clase I', false, false, 'Se llama Clase I a una relación normal entre las muelas de arriba y las de abajo, donde los huesos de las dos mandíbulas están bien proporcionados entre sí. Sin embargo, aunque el encaje de fondo sea normal, los dientes pueden estar apiñados, separados, rotados o inclinados. En estos casos el problema es de posición de los dientes y no de la proporción entre los huesos, y suele resolverse con ortodoncia.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Maloclusión Clase II', false, false, 'En la Clase II la mandíbula de abajo queda más atrás de lo normal respecto a la de arriba, o la de arriba está más adelantada. Por eso los dientes superiores se ven muy salidos y puede haber un mentón que parece pequeño. Puede afectar la masticación, aumentar el riesgo de golpes en los dientes de adelante y condicionar la estética del perfil. El tratamiento depende de la edad y de qué hueso interviene, y lo define el ortodoncista.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Maloclusión Clase III', false, false, 'En la Clase III la mandíbula de abajo queda más adelante de lo normal en relación con la de arriba, por lo que los dientes inferiores quedan por delante de los superiores. Puede deberse a una mandíbula inferior grande, a un maxilar superior pequeño o a una combinación de ambos, y a veces tiene un componente familiar. Puede afectar la masticación y el perfil de la cara. El tratamiento varía según la edad y la causa, y a veces requiere un enfoque combinado.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Mordida abierta', false, false, 'Hay mordida abierta cuando, al cerrar la boca, algunos dientes no se tocan y queda un espacio entre los de arriba y los de abajo. Es más común en la parte de adelante. Puede relacionarse con hábitos como chuparse el dedo, usar chupón por mucho tiempo, empujar los dientes con la lengua o respirar por la boca, y también con el crecimiento de los huesos. Puede afectar el morder, el habla y la estética.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Mordida profunda', false, false, 'En una mordida profunda, los dientes de arriba cubren demasiado a los de abajo cuando se cierra la boca. En casos marcados, los dientes de abajo pueden tocar la encía por detrás de los de arriba, lo que provoca desgaste o molestias. Puede deberse al tamaño de los huesos, a la posición de los dientes o a hábitos. Se valora con un estudio completo, porque el tratamiento depende de la causa.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Mordida cruzada anterior', false, false, 'Es cuando uno o más dientes de arriba, en la parte de adelante, quedan por detrás de los de abajo al cerrar la boca, al revés de lo habitual. Puede desgastar los dientes y dañar la encía por el golpe constante al morder. Se puede deber a la posición de un diente o a la relación entre los huesos. Mientras más temprano se detecta, más opciones de tratamiento hay, y por eso conviene valorarla pronto, sobre todo en niños.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Mordida cruzada posterior', false, false, 'Ocurre cuando los dientes de atrás de arriba encajan por dentro de los de abajo, en uno o ambos lados, en lugar de quedar por fuera como normalmente sucede. Muchas veces se debe a que el maxilar superior es angosto. Puede hacer que la mandíbula se desvíe al cerrar, provocar desgaste desigual y molestias en la articulación. En niños suele tratarse con aparatos que ensanchan el paladar, y en adultos las opciones varían.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Resalte aumentado', false, false, 'El resalte es la distancia entre los dientes de arriba y los de abajo, medida de adelante hacia atrás. Cuando es grande, los dientes frontales superiores se ven más salidos y quedan más expuestos a golpes y fracturas, además de afectar la forma de cerrar los labios. Puede deberse a la posición de los dientes, al tamaño de los huesos o a hábitos infantiles. La ortodoncia es la vía principal para corregirlo.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida y alineación', 'Desvío de la línea media', false, false, 'La línea media es la línea imaginaria que pasa entre los dos dientes frontales superiores, y normalmente coincide con la de los dientes de abajo y con el centro de la cara. Si está corrida, se nota en la sonrisa. Puede deberse a un diente que se movió, a la pérdida de un diente, al apiñamiento o a una diferencia entre los lados de la mandíbula. Se valora con un estudio, porque la solución depende de la causa.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Función y articulación', 'Bruxismo', false, false, 'El bruxismo es apretar o rechinar los dientes, muchas veces de noche y sin darse cuenta. Se relaciona con el estrés, el sueño y la forma de la mordida. Con el tiempo puede desgastar o fracturar los dientes, causar sensibilidad y producir dolor de cabeza o cansancio en la mandíbula al despertar. No se cura del todo, pero se puede controlar, por ejemplo con una placa de descanso que protege los dientes y alivia la tensión.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Función y articulación', 'Trastorno de la articulación (ATM)', false, false, 'La articulación temporomandibular, o ATM, es la que une la mandíbula con el cráneo, justo delante de los oídos. Cuando se altera puede dar chasquidos, dolor al abrir la boca o masticar, limitación del movimiento, dolor de cabeza o de oído. Puede relacionarse con bruxismo, estrés, golpes o la forma de morder. El dentista evalúa cada caso y puede recomendar medidas de cuidado, una placa de descanso u otros tratamientos.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Función y articulación', 'Perfil facial', false, false, 'El perfil facial es la forma de la cara vista de lado, y refleja cómo están ubicados la frente, la nariz, los labios y el mentón. La posición de los dientes y de los huesos de las mandíbulas influye en cómo se ve. Se estudia con fotografías y radiografías para planear la ortodoncia, porque mover los dientes también puede cambiar un poco la apariencia del perfil. Cada rostro es distinto y el plan se adapta a usted.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Estética', 'Dientes pequeños o de forma irregular', true, false, 'Algunas personas tienen dientes más pequeños de lo normal, con forma de clavija o con bordes irregulares, ya sea de nacimiento o por desgaste. Esto puede dejar espacios, dar una sonrisa dispareja o hacer que los dientes se vean cortos. No es un problema de salud, sino una decisión estética. Se pueden mejorar con restauraciones, carillas o coronas, y el dentista le muestra qué opciones existen según la condición de sus dientes.', 'operatoria_color'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Estética', 'Pérdida de volumen o líneas de expresión', false, false, 'Con la edad, y también por la genética y los hábitos, la cara pierde volumen y aparecen líneas de expresión alrededor de la boca, la frente o el entrecejo. Los labios y las mejillas pueden verse más delgados. La armonización orofacial reúne procedimientos que buscan equilibrar la apariencia del rostro junto con la sonrisa. Se valora de forma individual en consulta, y se explica qué es posible y qué no antes de decidir.', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Tejidos blandos', 'Lesión en tejidos blandos', false, false, 'Se llama así a cualquier cambio en las encías, la lengua, las mejillas, el paladar o el piso de la boca, como una llaga, una mancha, un bulto o una zona que no cicatriza. La mayoría son pasajeras y se deben a roces, mordidas o irritación. Sin embargo, si una lesión dura más de dos semanas, el dentista debe revisarla y, en algunos casos, tomar una pequeña muestra para analizarla. Revisarla a tiempo siempre es lo más seguro.', 'otro'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes', 'Diente muy destruido', true, false, 'Es un diente que perdió una parte tan grande de su estructura, por caries, por golpes o por restauraciones muy extensas, que ya queda poco para sostener un arreglo. A veces todavía se puede reconstruir con un poste y una corona, y otras veces es más seguro retirarlo. El dentista lo decide con una radiografía, viendo cuánta raíz sana queda y si el diente aguantaría las fuerzas de la masticación.', 'caries_fracturas'::text, null::text, '{}'::text[], 'destruido', false, false, false),
    ('Encías', 'Agrandamiento de la encía (hiperplasia gingival)', true, false, 'Es cuando la encía crece más de lo normal y cubre una parte mayor del diente, con una forma abultada o redondeada. Puede deberse a la inflamación por placa, a cambios hormonales o al efecto secundario de algunos medicamentos. Además de afectar la apariencia, dificulta la limpieza y favorece que la inflamación continúe. El dentista busca la causa y, según el caso, indica una limpieza profunda o una pequeña cirugía para recortar el exceso.', 'encias_hueso'::text, null::text, '{}'::text[], 'hiperplasia', false, false, false),
    ('Encías', 'Seno maxilar bajo (neumatizado)', true, false, 'El seno maxilar es un espacio con aire dentro del hueso de la mejilla, justo encima de las muelas superiores. En algunas personas ese espacio es muy grande o baja hasta quedar muy cerca de las raíces, y deja poco hueso para colocar un implante. Se detecta en radiografías y tomografías. Si falta hueso, existen procedimientos para levantar el piso del seno y ganar espacio, que el dentista le explicará en su caso.', 'encias_hueso'::text, null::text, '{}'::text[], 'seno', false, false, false),
    ('Dientes', 'Lesión en la punta de la raíz (lesión apical)', true, false, 'Es una zona oscura que se ve en la radiografía alrededor de la punta de la raíz, y que indica que hay una infección o inflamación en el hueso de esa zona, casi siempre porque el nervio del diente se dañó. A veces no duele y se descubre en un control. Puede ser leve, moderada o severa según su tamaño. Suele tratarse con una endodoncia o con un retratamiento, y se vigila con radiografías hasta que el hueso se recupere.', 'endodoncia'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'lesion_apical', false, false, false),
    ('Dientes', 'Instrumento roto en el conducto', true, false, 'Durante una endodoncia se usan limas muy finas para limpiar el interior de la raíz. En raras ocasiones una de ellas se quiebra y un pedacito queda dentro del conducto. No siempre causa problemas, pero puede impedir limpiar bien esa zona. El dentista lo ve en la radiografía y valora si se puede retirar, rodear con el tratamiento o dejarlo bajo control, según el estado del diente y de la raíz.', 'endodoncia'::text, null::text, '{}'::text[], 'instrumento', false, false, false),
    ('Dientes', 'Reabsorción de la raíz', true, false, 'La reabsorción es una pérdida progresiva de parte de la raíz, como si el propio cuerpo la fuera desgastando desde afuera o desde adentro. Puede producirse por golpes, por una infección, por movimientos de ortodoncia o sin causa clara, y al inicio casi no da síntomas. Se identifica en radiografías. Según su ubicación y su avance, puede ser posible detenerla con tratamiento, o puede ser necesario valorar otras opciones para el diente.', 'endodoncia'::text, 'ubicacion', array['externo', 'interno']::text[], 'reabsorcion', false, false, false),
    ('Tratamientos previos', 'Implante existente', true, false, 'Un implante es un tornillo de titanio que se colocó en el hueso para reemplazar la raíz de un diente. Con buen cuidado puede durar muchos años, pero igual que un diente natural necesita higiene y controles. Aquí se anota cómo se encuentra: si está bien, si quedó en una posición poco favorable o si hay pérdida de hueso o retracción de la encía a su alrededor, que son señales que el dentista debe vigilar o tratar a tiempo.', 'ausentes_implantes'::text, 'estado', array['ok', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida']::text[], 'implante', false, false, false),
    ('Ausencias y espacios', 'Diente impactado con infección', true, false, 'Un diente impactado es el que no logró salir a su lugar y quedó encerrado en el hueso o en la encía. Cuando además se infecta, es común notar dolor, inflamación, mal sabor o dificultad para abrir la boca, aunque a veces solo se descubre en la radiografía. La infección puede extenderse a los tejidos vecinos, por eso conviene atenderla pronto. Lo habitual es retirar el diente o liberar su zona, y el dentista lo valora en su caso.', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado_infectado', false, false, false),
    ('Tratamientos previos', 'Restauración existente', true, true, 'Una restauración es el material con el que se reparó un diente antes, como una resina o una amalgama. Aquí se anota cómo se encuentra hoy, y en qué caras del diente está, para dar seguimiento a las que están bien y programar el cambio de las que presentan algún problema, como filtración, desgaste, fractura, cambio de color o una apariencia que ya no es la ideal.', 'operatoria_color'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'restauracion', false, false, false),
    ('Tratamientos previos', 'Poste dentro de la raíz', true, false, 'Un poste es una pequeña varilla que se coloca dentro de la raíz de un diente con endodoncia para sostener la reconstrucción de la parte que se perdió. Si está bien ajustado, ayuda a que el diente resista la masticación. Si se afloja, se quiebra o queda con filtraciones, el diente puede fracturarse o infectarse. Aquí se anota cuál es su estado, para decidir si basta con vigilarlo o conviene rehacerlo.', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'poste', false, false, false),
    ('Tratamientos previos', 'Dientes unidos con férula (ferulización)', true, false, 'La ferulización consiste en unir dos o más dientes entre sí con un alambre fino y un material del color del diente, para que se sostengan unos a otros cuando alguno tiene movilidad, por ejemplo por pérdida de hueso. Con el tiempo puede aflojarse o acumular placa y sarro en los espacios. Aquí se anota si se encuentra en buen estado o si presenta problemas, para decidir si se mantiene, se repara o se cambia.', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'ferulizacion', false, false, false),
    ('Tratamientos previos', 'Carilla existente', true, false, 'Una carilla es una lámina delgada de porcelana o resina que se coloca sobre la cara visible de un diente para mejorar su forma, tamaño o color. Con los años puede despegarse, mancharse en los bordes, desgastarse o quebrarse. Aquí se anota cómo se encuentra cada una, para saber si basta con controlarla o si conviene repararla o reemplazarla.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'carilla', false, false, false),
    ('Tratamientos previos', 'Corona existente', true, false, 'Una corona es una funda que cubre todo el diente por encima de la encía, para protegerlo y devolverle su forma y su fuerza. Puede ser de metal, de porcelana o de ambos. Con el tiempo pueden aparecer caries en el borde, desgaste, fracturas, oscurecimiento o una apariencia poco estética. Aquí se anota el estado de cada una, para decidir si se deja en control o se reemplaza.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'corona', false, false, false),
    ('Tratamientos previos', 'Onlay existente', true, false, 'Un onlay es una restauración fuerte, hecha en laboratorio, que cubre una parte importante de la superficie de masticación de una muela sin necesidad de cubrir el diente completo. Con el paso del tiempo puede filtrarse en los bordes, desgastarse, fracturarse o cambiar de color. Aquí se anota cómo está cada uno, para saber si se mantiene en control o si es mejor repararlo o cambiarlo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'onlay', false, false, false),
    ('Tratamientos previos', 'Puente existente', true, false, 'Un puente reemplaza uno o varios dientes ausentes apoyándose en los dientes de los lados, que se tallan para sostenerlo. Con los años puede aparecer caries en los dientes que lo sostienen, desgaste, fracturas o problemas de encía y de color. Aquí se anota cómo se encuentra, para decidir si se deja en control o si conviene rehacerlo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'puente', false, false, false),
    ('Tratamientos previos', 'Prótesis existente', true, false, 'Una prótesis es un aparato que repone varios dientes o todos los dientes que faltan, y puede ser removible o fija. Con el uso se desgasta, se fractura, se afloja o deja de ajustar bien, porque la encía y el hueso cambian con los años. Aquí se anota cómo está la que usa hoy, para saber si necesita reparación, un ajuste o un reemplazo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'protesis', false, false, false),
    ('Otros', 'Otro diagnóstico', true, false, 'Es un diagnóstico que no aparece en la lista, y que el dentista anotó con un nombre propio. Puede referirse a uno o varios dientes, o a la boca en general, y trae sus observaciones para que usted entienda qué se encontró y por qué importa. Si tiene dudas sobre este punto, el dentista se lo explicará con más detalle durante la consulta.', 'otro'::text, null::text, '{}'::text[], null::text, true, false, false)
  ) as v (grupo, nombre, usa_dientes, usa_caras, texto, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where not exists (select 1 from public.hallazgos x where x.clinica_id = c and x.nombre = v.nombre);

  -- Un hallazgo que ya existía se clasifica una sola vez (mientras no tenga pestaña): lo que la clínica ya clasificó no se pisa.
  update public.hallazgos h set pestana = v.pestana, opcion_tipo = v.opcion_tipo, opciones = v.opciones, dibujo = coalesce(h.dibujo, v.dibujo), libre = v.libre,
    usa_dientes = h.usa_dientes or v.dientes_opcionales, dientes_opcionales = v.dientes_opcionales, caras_opcionales = v.caras_opcionales and h.usa_caras -- una clínica con ese hallazgo sin caras no rompe el check: solo se queda sin caras opcionales
  from (values
    ('Caries', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Mancha blanca (caries incipiente)', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Restauración filtrada o en mal estado', 'operatoria_color'::text, null::text, '{}'::text[], 'restauracion_mala', false, false, false),
    ('Diente fracturado o fisurado', 'caries_fracturas'::text, 'ubicacion', array['corona', 'raiz']::text[], 'fractura', false, false, true),
    ('Desgaste dental', 'caries_fracturas'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'desgaste', false, false, true),
    ('Desgaste en el cuello del diente', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Sensibilidad dental', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Cambio de color del diente', 'operatoria_color'::text, null::text, '{}'::text[], 'color', false, false, false),
    ('Nervio inflamado (pulpitis)', 'endodoncia'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Nervio sin vida (necrosis pulpar)', 'endodoncia'::text, null::text, '{}'::text[], 'necrosis', false, false, false),
    ('Infección en la raíz (absceso)', 'endodoncia'::text, null::text, '{}'::text[], 'lesion_apical', false, false, false),
    ('Diente con tratamiento de nervio previo', 'endodoncia'::text, 'estado', array['aceptable', 'no_aceptable']::text[], 'conductos', false, false, false),
    ('Raíz remanente', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente con movilidad', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, false, false),
    ('Corona o puente en mal estado', 'rehabilitacion'::text, null::text, '{}'::text[], 'corona_mala', false, false, false),
    ('Caries en diente de leche', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Diente ausente', 'ausentes_implantes'::text, null::text, '{}'::text[], 'ausente', false, false, false),
    ('Diente retenido o impactado', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado', false, false, false),
    ('Tercer molar (muela del juicio)', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente de más (supernumerario)', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Placa y sarro', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Gingivitis', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Periodontitis', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'hueso', false, true, false),
    ('Recesión de encía', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'recesion', false, false, false),
    ('Sonrisa gingival', 'encias_hueso'::text, null::text, '{}'::text[], 'sonrisa_gingival', false, false, false),
    ('Apiñamiento dental', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Espacios entre dientes (diastema)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente rotado (giroversión)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase I', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase II', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase III', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida abierta', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida profunda', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida cruzada anterior', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida cruzada posterior', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Resalte aumentado', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Desvío de la línea media', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Bruxismo', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Trastorno de la articulación (ATM)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Perfil facial', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes pequeños o de forma irregular', 'operatoria_color'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Pérdida de volumen o líneas de expresión', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Lesión en tejidos blandos', 'otro'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente muy destruido', 'caries_fracturas'::text, null::text, '{}'::text[], 'destruido', false, false, false),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'encias_hueso'::text, null::text, '{}'::text[], 'hiperplasia', false, false, false),
    ('Seno maxilar bajo (neumatizado)', 'encias_hueso'::text, null::text, '{}'::text[], 'seno', false, false, false),
    ('Lesión en la punta de la raíz (lesión apical)', 'endodoncia'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'lesion_apical', false, false, false),
    ('Instrumento roto en el conducto', 'endodoncia'::text, null::text, '{}'::text[], 'instrumento', false, false, false),
    ('Reabsorción de la raíz', 'endodoncia'::text, 'ubicacion', array['externo', 'interno']::text[], 'reabsorcion', false, false, false),
    ('Implante existente', 'ausentes_implantes'::text, 'estado', array['ok', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida']::text[], 'implante', false, false, false),
    ('Diente impactado con infección', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado_infectado', false, false, false),
    ('Restauración existente', 'operatoria_color'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'restauracion', false, false, false),
    ('Poste dentro de la raíz', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'poste', false, false, false),
    ('Dientes unidos con férula (ferulización)', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'ferulizacion', false, false, false),
    ('Carilla existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'carilla', false, false, false),
    ('Corona existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'corona', false, false, false),
    ('Onlay existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'onlay', false, false, false),
    ('Puente existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'puente', false, false, false),
    ('Prótesis existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'protesis', false, false, false),
    ('Otro diagnóstico', 'otro'::text, null::text, '{}'::text[], null::text, true, false, false)
  ) as v (nombre, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where h.clinica_id = c and h.nombre = v.nombre and h.borrado_en is null and h.pestana is null;

  insert into public.tratamientos (clinica_id, grupo, nombre, unidad, precio, texto_paciente, dibujo)
  select c, v.grupo, v.nombre, v.unidad, v.precio, v.texto, v.dibujo from (values
    ('Diagnóstico', 'Consulta diagnóstica', 'unidad', 60000, 'Es la primera cita completa, en la que el dentista revisa su boca con detalle y conversa con usted sobre lo que le molesta y lo que desea lograr. Normalmente incluye radiografías, modelos de sus dientes y el registro de cada diente en el odontograma, aunque según el caso las radiografías y los modelos pueden cobrarse aparte. Con esa información se hace el diagnóstico y se arma su plan de tratamiento.', null::text),
    ('Diagnóstico', 'Radiografía', 'unidad', 25000, 'Es una imagen que permite ver lo que no se alcanza a ver con los ojos, como el interior de los dientes, la raíz, el hueso que los sostiene y las caries que se esconden entre dientes. Se toma en pocos segundos y es indolora. Se usa dosis baja de radiación y el dentista la indica solo cuando aporta información necesaria para el diagnóstico o para vigilar un tratamiento. Se siguen las medidas de protección que corresponden.', null::text),
    ('Diagnóstico', 'Radiografía panorámica', 'unidad', 30000, 'Es una sola imagen que muestra todos los dientes, ambas mandíbulas y las articulaciones de la mandíbula. Para tomarla, usted se queda de pie, sin moverse, unos segundos mientras el equipo gira alrededor de su cabeza, sin ningún dolor. Sirve para ver dientes que no han salido, muelas del juicio, pérdida de hueso y otras situaciones, y es muy útil para planear tratamientos como ortodoncia, cirugías o implantes.', null::text),
    ('Diagnóstico', 'Estudio de ortodoncia', 'unidad', 75000, 'Es el conjunto de registros que el ortodoncista necesita para planear su tratamiento. Incluye radiografías, fotografías de la cara y de los dientes, y modelos o escaneos de la boca. Con eso se analizan la posición de los dientes, el tamaño y la relación de los huesos y el perfil de la cara, y se define qué tipo de aparato conviene, cuánto puede durar y qué se espera lograr. También sirve de punto de partida para comparar el avance.', null::text),
    ('Diagnóstico', 'Fotografías clínicas', 'unidad', 30000, 'Son fotos de la cara, la sonrisa y el interior de la boca que se toman en el consultorio con luz y ángulos controlados. Quedan guardadas en su expediente y permiten estudiar con calma cada detalle, explicarle lo que se observa y comparar la situación antes, durante y después del tratamiento. Son parte del diagnóstico en ortodoncia y en tratamientos estéticos, y no se usan para otro fin sin su autorización.', null::text),
    ('Prevención y encías', 'Limpieza con flúor', 'unidad', 45000, 'La limpieza profesional retira la placa y el sarro que no se quitan con el cepillado, y pule los dientes para que las bacterias se adhieran con menos facilidad. Luego se aplica flúor, un mineral que fortalece el esmalte. No es dolorosa, aunque si las encías están inflamadas puede haber algo de molestia o sangrado. Se recomienda repetirla periódicamente, con la frecuencia que indique el dentista según su riesgo de caries y de enfermedad de encías.', null::text),
    ('Prevención y encías', 'Limpieza con raspado', 'unidad', 60000, 'Cuando hay mucho sarro acumulado, sobre todo cerca o debajo de la encía, se hace una limpieza más profunda con un aparato de ultrasonido y con instrumentos manuales. Se retira el sarro de la superficie de los dientes y se pulen, para que la encía pueda desinflamarse. Puede aplicarse anestesia local si hay sensibilidad. Después, el dentista le indica cómo cuidar la zona en casa y cada cuánto debe volver a controles.', null::text),
    ('Prevención y encías', 'Sellante de fosas y fisuras', 'diente', 35000, 'Las muelas tienen surcos profundos donde se acumulan restos de comida y donde el cepillo no llega bien. El sellante es una capa fina de material líquido que se aplica sobre esos surcos y se endurece con una luz especial. No requiere anestesia ni se corta el diente. Ayuda a reducir el riesgo de caries en esa zona, aunque no sustituye el cepillado. Se revisa en los controles y se repara si se desgasta.', null::text),
    ('Prevención y encías', 'Raspado y alisado radicular', 'unidad', 55000, 'Es un tratamiento para la enfermedad de las encías que ya llegó por debajo de ellas. Con anestesia local, se limpian las raíces de los dientes para retirar sarro y bacterias de las bolsas que se formaron, y se alisa la superficie para que la encía vuelva a adherirse mejor. Suele hacerse por sectores, en una o varias citas. Después se necesita un buen cuidado en casa y controles periódicos para mantener el resultado.', null::text),
    ('Prevención y encías', 'Cirugía periodontal', 'unidad', 160000, 'Es un procedimiento que se realiza con anestesia local cuando la limpieza profunda no es suficiente para controlar la enfermedad de las encías. El dentista separa la encía para llegar a la raíz, limpiar con mayor precisión y, si se requiere, reacomodar los tejidos. Puede haber algo de inflamación y molestia los primeros días, que se controlan con indicaciones y medicamentos. Después necesita cuidados especiales y controles para vigilar la cicatrización.', null::text),
    ('Restauraciones', 'Resina simple', 'diente', 50000, 'Es el arreglo de una caries pequeña o de un desgaste que afecta una sola cara del diente. Se quita la parte dañada y se rellena con resina, un material del color del diente que se endurece con una luz. Normalmente se hace con anestesia local en una sola cita. Al terminar se pule y se revisa la mordida. Es una forma de conservar el diente y devolverle su forma y función.', 'restauracion'),
    ('Restauraciones', 'Resina compleja', 'diente', 75000, 'Es la reconstrucción con resina de un diente que perdió más estructura, como cuando la caries o la fractura afectan dos o más caras. Se limpia la zona dañada y se va reconstruyendo el diente por capas, que se endurecen con luz, hasta recuperar su forma y su contacto con los dientes vecinos. Se realiza con anestesia local y suele terminarse en una cita. Se ajusta la mordida al final para que se sienta cómoda.', 'restauracion'),
    ('Restauraciones', 'Resina cervical', 'diente', 50000, 'Es una resina que se coloca en la zona del diente cercana a la encía, donde a veces se forman muescas o caries. Se limpia el área y se rellena con material del color del diente, lo que protege la raíz, reduce la sensibilidad y mejora la apariencia. Muchas veces se hace con anestesia local en una sola cita. También es importante corregir la causa, como un cepillado muy fuerte o una mordida que carga de más al diente.', 'restauracion'),
    ('Restauraciones', 'Reconstrucción por fractura', 'diente', 75000, 'Cuando un diente se quiebra por un golpe o por desgaste, se puede reconstruir con resina, un material del color del diente. El dentista elige el tono, da forma al material por capas y lo endurece con luz hasta devolverle su tamaño y su aspecto. El procedimiento puede requerir anestesia. Si la fractura llegó al nervio o dejó muy poco diente, quizá se necesite un tratamiento adicional, como endodoncia o corona, que se le explicará aparte.', 'restauracion'),
    ('Restauraciones', 'Provisional', 'diente', 60000, 'Es una restauración temporal que protege el diente mientras se espera un tratamiento definitivo, por ejemplo mientras se fabrica una corona o se completa un tratamiento de nervio. Está hecha de un material que se coloca fácilmente y dura un tiempo limitado, por lo que no está diseñada para quedarse. Conviene masticar con cuidado y evitar alimentos duros o pegajosos. Si se despega o se quiebra, hay que avisar a la clínica para repararla.', null::text),
    ('Endodoncia', 'Endodoncia en diente anterior', 'diente', 85000, 'Es el tratamiento de conductos de los dientes del frente, que suelen tener una raíz. Se realiza con anestesia local: se abre el diente, se retira el nervio dañado o infectado, se limpia y se desinfecta el interior y se rellena para sellarlo. Luego el diente se restaura y, según el caso, se protege con una corona. La meta es conservar el diente natural en lugar de retirarlo. Después puede haber molestia leve unos días.', 'conductos'),
    ('Endodoncia', 'Endodoncia en premolar', 'diente', 110000, 'Los premolares son los dientes que están entre los colmillos y las muelas, y suelen tener una o dos raíces. La endodoncia consiste en retirar el nervio inflamado o infectado con anestesia local, limpiar y desinfectar los conductos y sellarlos con un material especial. Puede hacerse en una o varias citas. Como el diente queda más frágil, el dentista normalmente recomienda restaurarlo bien y, en muchos casos, protegerlo con una corona.', 'conductos'),
    ('Endodoncia', 'Endodoncia en molar', 'diente', 195000, 'Las muelas tienen varias raíces y conductos más finos y curvos, por lo que su tratamiento de nervio es el más largo y delicado. Con anestesia local, se retira el nervio dañado, se limpian y desinfectan los conductos y se sellan. Puede requerir más de una cita. La muela queda con menos estructura, así que normalmente se recomienda protegerla con una corona después. Se hace para evitar que se infecte o que sea necesario retirarla.', 'conductos'),
    ('Endodoncia', 'Retratamiento de endodoncia', 'diente', 85000, 'A veces un diente que ya tuvo tratamiento de nervio vuelve a infectarse o a molestar, porque quedaron bacterias o entró contaminación después. El retratamiento consiste en reabrir el diente, retirar el relleno anterior, limpiar y desinfectar de nuevo los conductos y volver a sellarlos. Es más complejo que el primero y su resultado depende de cada caso. Si no es posible repetirlo, el dentista le explicará otras opciones, como una pequeña cirugía en la punta de la raíz.', 'conductos'),
    ('Endodoncia', 'Pulpotomía', 'diente', 55000, 'Es un tratamiento en el que se retira solo la parte superior del nervio, la que está inflamada, y se deja la parte sana de la raíz protegida con un material especial. Se usa sobre todo en dientes de leche con caries profunda, y a veces en dientes permanentes jóvenes. Se hace con anestesia local, y luego el diente se restaura, muchas veces con una corona. Permite conservar el diente hasta que le llegue su momento natural de caerse.', null::text),
    ('Endodoncia', 'Poste y muñón', 'diente', 100000, 'Cuando a un diente con tratamiento de nervio le queda muy poca estructura, hace falta darle un soporte antes de colocarle una corona. El poste es una pequeña varilla que se fija dentro de la raíz, y el muñón es el material que reconstruye la parte superior del diente. Juntos forman una base firme sobre la cual se cementa la corona. Es una pieza que no se ve, porque queda cubierta por la corona.', 'poste'),
    ('Coronas y prótesis', 'Corona de porcelana o zirconio', 'diente', 275000, 'Es una pieza que cubre todo el diente y que se fabrica en laboratorio con un material de color similar al del diente, como porcelana o zirconio. Se desgasta el diente un poco para darle espacio, se toma una medida de la boca o un escaneo y se coloca una corona provisional mientras se fabrica la definitiva. En la segunda cita se prueba y se cementa. Se usa para proteger dientes débiles, quebrados o con tratamiento de nervio.', 'corona'),
    ('Coronas y prótesis', 'Corona de metal y porcelana', 'diente', 255000, 'Es una corona con una base de metal cubierta por porcelana del color del diente. El metal le da resistencia y la porcelana, la apariencia natural. Se prepara el diente, se toma una medida o escaneo, se coloca una corona provisional y, cuando la definitiva está lista, se prueba y se cementa. Se usa para proteger dientes debilitados o reemplazar coronas viejas. Con los años, en el borde de la encía puede notarse una línea oscura del metal.', 'corona'),
    ('Coronas y prótesis', 'Corona metálica', 'diente', 240000, 'Es una corona fabricada completamente en metal. Es muy resistente y exige remover menos cantidad de diente, por eso se usa sobre todo en muelas de atrás donde la fuerza al masticar es alta y donde la apariencia importa menos. Se prepara el diente, se toma una medida, se coloca un provisional y luego se cementa la definitiva. Su desventaja principal es el color metálico, que se nota si se ve al sonreír.', 'corona'),
    ('Coronas y prótesis', 'Prótesis parcial removible', 'arcada', 245000, 'Es una prótesis que repone varios dientes perdidos y que usted puede quitarse y ponerse. Se apoya en los dientes que quedan y en la encía, con ganchos o cierres que la sostienen. Se fabrica con una medida de su boca y requiere varias citas de prueba y ajuste. Puede ser de acrílico, de un material flexible o con estructura de metal. Necesita limpieza diaria y revisiones, porque la boca cambia con el tiempo y puede ser necesario ajustarla.', 'protesis'),
    ('Coronas y prótesis', 'Prótesis total (dentadura completa)', 'arcada', 265000, 'Es la dentadura que reemplaza todos los dientes de una arcada, la de arriba o la de abajo. Se apoya sobre la encía y se hace a la medida con varias citas para tomar medidas, probar y ajustar. Al comienzo se necesita un tiempo de adaptación para hablar y masticar con ella, y es normal que requiera algunos ajustes. Se retira para dormir y para la limpieza, y se revisa periódicamente, porque la encía cambia con los años.', 'protesis'),
    ('Implantes', 'Implante dental', 'diente', 550000, 'Un implante es un pequeño tornillo de titanio que se coloca en el hueso, en el lugar de la raíz de un diente que falta. Se hace con anestesia local en una cirugía programada. Luego se espera un tiempo para que el hueso se integre al implante, y después se coloca encima la corona. Para saber si es una opción para usted, el dentista revisa la cantidad de hueso, el estado de las encías y su salud general, y se puede necesitar un estudio de imagen.', 'implante'),
    ('Implantes', 'Corona sobre implante', 'diente', 510000, 'Es la pieza que se ve sobre un implante y que reemplaza la parte visible del diente que faltaba. Se fabrica en laboratorio con una medida de la boca o un escaneo, en un material como la porcelana o el zirconio, y se une al implante mediante un pequeño conector llamado pilar. Se hace una vez que el hueso se ha integrado al implante. Requiere la misma higiene que un diente natural y controles periódicos.', 'corona'),
    ('Implantes', 'Sobredentadura sobre implantes', 'arcada', 780000, 'Es una dentadura removible que, en lugar de apoyarse solo sobre la encía, se sujeta a implantes mediante unos pequeños cierres. Eso le da más firmeza que una dentadura convencional, y reduce que se mueva al hablar o masticar. Usted se la quita para limpiarla y para dormir. Requiere colocar los implantes en una cirugía y esperar su integración al hueso. Después necesita controles y cambios periódicos de los cierres.', null::text),
    ('Cirugía', 'Extracción simple', 'diente', 50000, 'Es el retiro de un diente que está visible en la boca y que puede sacarse sin necesidad de abrir la encía. Se hace con anestesia local, por lo que durante el procedimiento no debería sentir dolor, solo presión. Después de la extracción, el dentista le dará indicaciones para cuidar la herida, controlar el sangrado y la inflamación, y evitar complicaciones como la alveolitis. Es normal sentir molestia los primeros días.', 'extraccion'),
    ('Cirugía', 'Extracción compleja', 'diente', 70000, 'Se llama así cuando el diente está quebrado, tiene raíces curvas o muy firmes, o se encuentra parcialmente cubierto por hueso o encía. Puede requerir abrir la encía, dividir el diente en partes o retirar un poco de hueso para sacarlo con seguridad. Se hace con anestesia local y, después, se sutura la encía. Puede haber más inflamación y molestia que en una extracción simple, y se entregan indicaciones por escrito para el cuidado en casa.', 'extraccion'),
    ('Cirugía', 'Extracción de muela del juicio', 'diente', 135000, 'Es la cirugía para retirar una muela del juicio que no ha podido salir bien, que está inclinada o que se encuentra debajo de la encía o del hueso. Se hace con anestesia local, y a veces se acompaña de sedación si el dentista lo recomienda. Se abre la encía, se retira la muela y se sutura. Después es normal tener inflamación y molestia unos días, y se indican medicamentos y cuidados para una buena recuperación.', 'extraccion'),
    ('Cirugía', 'Exposición de diente retenido', 'diente', 75000, 'Cuando un diente no sale por sí solo, el ortodoncista puede pedir una pequeña cirugía para dejarlo al descubierto. Con anestesia local, se abre la encía sobre el diente y, en muchos casos, se pega un pequeño botón al que luego se conecta una cadena o un resorte de ortodoncia. Con el tiempo, el diente se va guiando hasta su lugar en la fila. Es un trabajo conjunto entre el cirujano y el ortodoncista.', null::text),
    ('Ortodoncia', 'Ortodoncia con brackets metálicos', 'cuotas', 1300000, 'Son pequeñas piezas de metal que se pegan a los dientes y que, unidas por un alambre, los van moviendo poco a poco hacia su lugar. Es la opción más conocida y resistente. Usted viene a controles cada mes para ajustar el aparato, y la duración total depende de cada caso. Requiere una higiene muy cuidadosa y evitar alimentos duros o pegajosos. Al terminar se usa un retenedor para ayudar a mantener la posición de los dientes.', null::text),
    ('Ortodoncia', 'Ortodoncia con brackets estéticos', 'cuotas', 1685000, 'Funcionan igual que los brackets metálicos, pero las piezas son de un material transparente o del color del diente, por lo que se notan menos al sonreír. Se pegan a los dientes y, con un alambre, los van moviendo hacia su posición. Requieren controles mensuales y buen cuidado, porque pueden manchar o quebrarse más fácilmente que los metálicos. La duración y la forma de trabajar dependen del diagnóstico. Al terminar se usa un retenedor.', null::text),
    ('Ortodoncia', 'Alineadores transparentes (hasta 12)', 'cuotas', 695000, 'Son láminas plásticas transparentes, hechas a la medida de sus dientes con un escaneo o un molde. Cada juego mueve los dientes un poco, y usted cambia de alineador según indique el ortodoncista. Se retiran para comer y cepillarse, pero hay que llevarlos puestos la mayor parte del día para que funcionen. Esta opción de hasta 12 alineadores es para casos sencillos, y se valora en el diagnóstico si es adecuada para usted.', null::text),
    ('Ortodoncia', 'Alineadores transparentes (hasta 25)', 'cuotas', 1370000, 'Es el mismo sistema de láminas plásticas transparentes y removibles, pero con un plan de hasta 25 alineadores, pensado para casos de mayor movimiento. Cada juego se usa por el tiempo que indique el ortodoncista, casi todo el día, y se quita para comer y cepillarse. Requiere constancia, porque si no se usan como se indica, el tratamiento se atrasa. Se valora en el diagnóstico si el caso puede resolverse con esta opción.', null::text),
    ('Ortodoncia', 'Control mensual de ortodoncia', 'unidad', 45000, 'Es la cita periódica durante el tratamiento de ortodoncia. En ella se revisa cómo van moviéndose los dientes, se cambia o se ajusta el alambre y se revisa que los aparatos estén firmes. También se refuerzan las instrucciones de higiene. Faltar a los controles o espaciarlos demasiado puede alargar el tratamiento. Si un aparato se despega o le molesta entre citas, conviene comunicarse con la clínica para que se lo revisen.', null::text),
    ('Ortodoncia', 'Retenedor fijo', 'unidad', 105000, 'Es un alambre delgado que se pega por detrás de los dientes del frente al terminar la ortodoncia (el precio incluye las dos arcadas), con el fin de ayudar a que se mantengan en su nueva posición. No se ve desde afuera y usted no se lo quita. Requiere limpiar con cuidado, usando hilo especial, y conviene revisarlo en los controles porque puede despegarse. Los dientes pueden volver a moverse con los años, y por eso se recomienda mantener la retención.', null::text),
    ('Ortodoncia', 'Retenedor removible', 'unidad', 120000, 'Es una placa o lámina transparente hecha a la medida (el precio incluye las dos arcadas), que se usa al terminar la ortodoncia para mantener los dientes en su lugar. Se coloca y se retira con facilidad. El dentista le indica cuántas horas al día y por cuánto tiempo debe usarlo, porque al principio se necesita más y luego puede reducirse. Hay que limpiarlo a diario, guardarlo en su estuche y cuidarlo del calor. Si se pierde o se quiebra, conviene reponerlo pronto.', null::text),
    ('Ortodoncia', 'Remoción de aparatos de ortodoncia', 'unidad', 110000, 'Es la cita en la que se terminan los brackets: se retiran con cuidado los aparatos y se limpia el material que quedó pegado en los dientes. Luego se pule y se toman las medidas necesarias para el retenedor, o se coloca el retenedor ese mismo día, según el caso. Normalmente no duele, aunque los dientes pueden sentirse sensibles unos días. Es un momento importante, pues empieza la etapa de retención para mantener el resultado.', null::text),
    ('Estética', 'Blanqueamiento en consultorio', 'unidad', 160000, 'Es un procedimiento que aclara el color de los dientes con un gel blanqueador que se aplica en el consultorio, protegiendo antes las encías. A veces se usa una luz para activar el producto. Se realiza en una cita y el dentista valora antes que sus dientes y encías estén sanos. Es común sentir algo de sensibilidad unos días. El resultado varía de una persona a otra, y no cambia el color de las restauraciones ni de las coronas.', 'blanqueamiento'),
    ('Estética', 'Blanqueamiento en casa', 'unidad', 160000, 'Se hacen fundas de plástico a la medida de sus dientes. En ellas se coloca un gel blanqueador de baja concentración y las usa en su casa, durante el tiempo y la frecuencia que le indique el dentista. Es un proceso más gradual que el del consultorio. Antes se revisa que no haya caries ni problemas de encías. Puede producir sensibilidad pasajera. El resultado varía de persona a persona, y el color de las restauraciones no cambia.', 'blanqueamiento'),
    ('Estética', 'Carilla de resina directa', 'diente', 100000, 'Es una capa de resina del color del diente que se construye directamente sobre su superficie para mejorar su forma, tamaño o color. El dentista la va moldeando por capas y las endurece con luz, y se termina en la misma cita. Muchas veces se necesita desgastar muy poco o nada el diente. Es una opción económica, pero puede manchar o desgastarse con los años más rápido que la porcelana, y a veces necesita pulido o reparación.', 'carilla'),
    ('Estética', 'Carilla de resina indirecta', 'diente', 130000, 'Es una lámina de resina fabricada fuera de la boca, en el laboratorio, a partir de una medida del diente, y luego pegada sobre su superficie frontal. Requiere dos citas, en las que se prepara el diente, se toma la medida y se pega la carilla definitiva. Mejora la forma, el tamaño o el color de los dientes. Al estar elaborada fuera de la boca, su acabado suele ser más uniforme que el de una carilla hecha directamente.', 'carilla'),
    ('Estética', 'Carilla de porcelana', 'diente', 265000, 'Es una lámina muy delgada de porcelana, hecha a la medida en laboratorio, que se pega a la cara visible del diente para cambiar su color, forma o tamaño. Se desgasta una capa muy fina del diente, se toma una medida o escaneo, se coloca un provisional y luego se pega la carilla definitiva. La porcelana mantiene bien su color y brillo. Ese desgaste no se puede revertir, así que el diente siempre necesitará una carilla u otra restauración, y el dentista le explica lo que implica antes de decidir.', 'carilla'),
    ('Estética', 'Diseño de sonrisa', 'unidad', 250000, 'Es un plan personalizado para mejorar la apariencia de su sonrisa, tomando en cuenta la forma, el tamaño y el color de los dientes, las encías y las proporciones de su rostro. Se parte de fotografías, escaneos o modelos, y se planea qué tratamientos hacen falta, como blanqueamiento, carillas, coronas o ortodoncia. Usted puede ver y opinar sobre la propuesta antes de empezar. El resultado final depende de la condición de sus dientes y de cada tratamiento.', null::text),
    ('Estética', 'Toxina botulínica', 'unidad', 150000, 'Es una sustancia que se inyecta en pequeñas cantidades en ciertos músculos de la cara para relajarlos. Se usa en armonización orofacial para suavizar líneas de expresión y, en algunos casos, para aliviar la tensión muscular de la mandíbula. Se aplica en consultorio con una aguja muy fina, y el efecto aparece en los días siguientes y es temporal, por lo que se repite si se desea mantenerlo. Se valora en consulta si es adecuada para usted.', null::text),
    ('Estética', 'Ácido hialurónico (relleno)', 'unidad', 180000, 'Es un gel que se inyecta en zonas de la cara, como los labios, las mejillas o alrededor de la boca, para devolver o aportar volumen y suavizar líneas. Es una sustancia que el cuerpo también produce de forma natural y se absorbe con el tiempo, por lo que su efecto no es permanente y puede necesitar repetirse. Puede causar hinchazón o moretones pasajeros. Se evalúa de manera individual qué cantidad y qué zonas son convenientes.', null::text),
    ('Odontopediatría', 'Corona de acero para diente de leche', 'diente', 70000, 'Es una cubierta de metal, hecha de fábrica, que se ajusta sobre un diente de leche muy dañado por caries o por falta de esmalte. Protege el diente, evita que se rompa más y lo mantiene en su lugar hasta que llegue el diente definitivo. Se coloca en una sola cita, con anestesia local, y dura generalmente hasta que el diente se cae solo. Es una solución resistente que se usa mucho en niños.', 'corona'),
    ('Odontopediatría', 'Mantenedor de espacio', 'unidad', 125000, 'Cuando un diente de leche se pierde antes de tiempo, los dientes vecinos pueden moverse hacia el hueco y quitar espacio al diente definitivo que viene. El mantenedor es un pequeño aparato de metal, hecho a la medida, que se coloca en la boca y conserva ese espacio hasta que el diente permanente salga. Normalmente no requiere anestesia y el niño debe cuidarlo con buena higiene. Se revisa en controles periódicos hasta que ya no se necesite.', null::text),
    ('Función', 'Placa de descanso (miorrelajante)', 'unidad', 145000, 'Es una placa de plástico duro, hecha a la medida de sus dientes, que se usa generalmente por la noche. Protege los dientes del desgaste cuando se aprietan o se rechinan, y ayuda a relajar los músculos de la mandíbula. No cura el bruxismo, pero reduce sus efectos. Se ajusta en la clínica para que quede cómoda y no cambie la mordida. Debe limpiarse a diario, y se revisa en los controles, porque con el uso se desgasta.', null::text)
  ) as v (grupo, nombre, unidad, precio, texto, dibujo)
  where not exists (select 1 from public.tratamientos x where x.clinica_id = c and x.nombre = v.nombre);

  update public.tratamientos t set dibujo = v.dibujo
  from (values
    ('Resina simple', 'restauracion'),
    ('Resina compleja', 'restauracion'),
    ('Resina cervical', 'restauracion'),
    ('Reconstrucción por fractura', 'restauracion'),
    ('Endodoncia en diente anterior', 'conductos'),
    ('Endodoncia en premolar', 'conductos'),
    ('Endodoncia en molar', 'conductos'),
    ('Retratamiento de endodoncia', 'conductos'),
    ('Poste y muñón', 'poste'),
    ('Corona de porcelana o zirconio', 'corona'),
    ('Corona de metal y porcelana', 'corona'),
    ('Corona metálica', 'corona'),
    ('Prótesis parcial removible', 'protesis'),
    ('Prótesis total (dentadura completa)', 'protesis'),
    ('Implante dental', 'implante'),
    ('Corona sobre implante', 'corona'),
    ('Extracción simple', 'extraccion'),
    ('Extracción compleja', 'extraccion'),
    ('Extracción de muela del juicio', 'extraccion'),
    ('Blanqueamiento en consultorio', 'blanqueamiento'),
    ('Blanqueamiento en casa', 'blanqueamiento'),
    ('Carilla de resina directa', 'carilla'),
    ('Carilla de resina indirecta', 'carilla'),
    ('Carilla de porcelana', 'carilla'),
    ('Corona de acero para diente de leche', 'corona')
  ) as v (nombre, dibujo)
  where t.clinica_id = c and t.nombre = v.nombre and t.borrado_en is null and t.dibujo is null;

  insert into public.hallazgo_tratamiento (clinica_id, hallazgo_id, tratamiento_id)
  select c, h.id, t.id from (values
    ('Caries', 'Resina simple'),
    ('Caries', 'Resina compleja'),
    ('Mancha blanca (caries incipiente)', 'Limpieza con flúor'),
    ('Restauración filtrada o en mal estado', 'Resina simple'),
    ('Restauración filtrada o en mal estado', 'Resina compleja'),
    ('Diente fracturado o fisurado', 'Reconstrucción por fractura'),
    ('Desgaste en el cuello del diente', 'Resina cervical'),
    ('Cambio de color del diente', 'Blanqueamiento en consultorio'),
    ('Cambio de color del diente', 'Blanqueamiento en casa'),
    ('Nervio inflamado (pulpitis)', 'Endodoncia en diente anterior'),
    ('Nervio inflamado (pulpitis)', 'Endodoncia en premolar'),
    ('Nervio inflamado (pulpitis)', 'Endodoncia en molar'),
    ('Nervio sin vida (necrosis pulpar)', 'Endodoncia en diente anterior'),
    ('Nervio sin vida (necrosis pulpar)', 'Endodoncia en premolar'),
    ('Nervio sin vida (necrosis pulpar)', 'Endodoncia en molar'),
    ('Infección en la raíz (absceso)', 'Endodoncia en diente anterior'),
    ('Infección en la raíz (absceso)', 'Endodoncia en premolar'),
    ('Infección en la raíz (absceso)', 'Endodoncia en molar'),
    ('Diente con tratamiento de nervio previo', 'Retratamiento de endodoncia'),
    ('Raíz remanente', 'Extracción simple'),
    ('Raíz remanente', 'Extracción compleja'),
    ('Corona o puente en mal estado', 'Corona de porcelana o zirconio'),
    ('Corona o puente en mal estado', 'Corona de metal y porcelana'),
    ('Corona o puente en mal estado', 'Corona metálica'),
    ('Caries en diente de leche', 'Resina simple'),
    ('Caries en diente de leche', 'Pulpotomía'),
    ('Caries en diente de leche', 'Corona de acero para diente de leche'),
    ('Diente ausente', 'Implante dental'),
    ('Diente ausente', 'Prótesis parcial removible'),
    ('Diente retenido o impactado', 'Exposición de diente retenido'),
    ('Tercer molar (muela del juicio)', 'Extracción de muela del juicio'),
    ('Placa y sarro', 'Limpieza con raspado'),
    ('Gingivitis', 'Limpieza con raspado'),
    ('Periodontitis', 'Raspado y alisado radicular'),
    ('Periodontitis', 'Cirugía periodontal'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en diente anterior'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en premolar'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en molar'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Retratamiento de endodoncia'),
    ('Instrumento roto en el conducto', 'Retratamiento de endodoncia'),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'Cirugía periodontal'),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'Limpieza con raspado'),
    ('Diente impactado con infección', 'Extracción compleja'),
    ('Diente impactado con infección', 'Exposición de diente retenido'),
    ('Apiñamiento dental', 'Ortodoncia con brackets metálicos'),
    ('Apiñamiento dental', 'Ortodoncia con brackets estéticos'),
    ('Apiñamiento dental', 'Alineadores transparentes (hasta 12)'),
    ('Apiñamiento dental', 'Alineadores transparentes (hasta 25)'),
    ('Espacios entre dientes (diastema)', 'Ortodoncia con brackets metálicos'),
    ('Espacios entre dientes (diastema)', 'Ortodoncia con brackets estéticos'),
    ('Espacios entre dientes (diastema)', 'Alineadores transparentes (hasta 12)'),
    ('Espacios entre dientes (diastema)', 'Alineadores transparentes (hasta 25)'),
    ('Diente rotado (giroversión)', 'Ortodoncia con brackets metálicos'),
    ('Diente rotado (giroversión)', 'Ortodoncia con brackets estéticos'),
    ('Diente rotado (giroversión)', 'Alineadores transparentes (hasta 12)'),
    ('Diente rotado (giroversión)', 'Alineadores transparentes (hasta 25)'),
    ('Maloclusión Clase I', 'Ortodoncia con brackets metálicos'),
    ('Maloclusión Clase I', 'Ortodoncia con brackets estéticos'),
    ('Maloclusión Clase I', 'Alineadores transparentes (hasta 12)'),
    ('Maloclusión Clase I', 'Alineadores transparentes (hasta 25)'),
    ('Maloclusión Clase II', 'Ortodoncia con brackets metálicos'),
    ('Maloclusión Clase II', 'Ortodoncia con brackets estéticos'),
    ('Maloclusión Clase II', 'Alineadores transparentes (hasta 12)'),
    ('Maloclusión Clase II', 'Alineadores transparentes (hasta 25)'),
    ('Maloclusión Clase III', 'Ortodoncia con brackets metálicos'),
    ('Maloclusión Clase III', 'Ortodoncia con brackets estéticos'),
    ('Maloclusión Clase III', 'Alineadores transparentes (hasta 12)'),
    ('Maloclusión Clase III', 'Alineadores transparentes (hasta 25)'),
    ('Mordida abierta', 'Ortodoncia con brackets metálicos'),
    ('Mordida abierta', 'Ortodoncia con brackets estéticos'),
    ('Mordida abierta', 'Alineadores transparentes (hasta 12)'),
    ('Mordida abierta', 'Alineadores transparentes (hasta 25)'),
    ('Mordida profunda', 'Ortodoncia con brackets metálicos'),
    ('Mordida profunda', 'Ortodoncia con brackets estéticos'),
    ('Mordida profunda', 'Alineadores transparentes (hasta 12)'),
    ('Mordida profunda', 'Alineadores transparentes (hasta 25)'),
    ('Mordida cruzada anterior', 'Ortodoncia con brackets metálicos'),
    ('Mordida cruzada anterior', 'Ortodoncia con brackets estéticos'),
    ('Mordida cruzada anterior', 'Alineadores transparentes (hasta 12)'),
    ('Mordida cruzada anterior', 'Alineadores transparentes (hasta 25)'),
    ('Mordida cruzada posterior', 'Ortodoncia con brackets metálicos'),
    ('Mordida cruzada posterior', 'Ortodoncia con brackets estéticos'),
    ('Mordida cruzada posterior', 'Alineadores transparentes (hasta 12)'),
    ('Mordida cruzada posterior', 'Alineadores transparentes (hasta 25)'),
    ('Resalte aumentado', 'Ortodoncia con brackets metálicos'),
    ('Resalte aumentado', 'Ortodoncia con brackets estéticos'),
    ('Resalte aumentado', 'Alineadores transparentes (hasta 12)'),
    ('Resalte aumentado', 'Alineadores transparentes (hasta 25)'),
    ('Desvío de la línea media', 'Ortodoncia con brackets metálicos'),
    ('Desvío de la línea media', 'Ortodoncia con brackets estéticos'),
    ('Desvío de la línea media', 'Alineadores transparentes (hasta 12)'),
    ('Desvío de la línea media', 'Alineadores transparentes (hasta 25)'),
    ('Bruxismo', 'Placa de descanso (miorrelajante)'),
    ('Trastorno de la articulación (ATM)', 'Placa de descanso (miorrelajante)'),
    ('Dientes pequeños o de forma irregular', 'Carilla de resina directa'),
    ('Dientes pequeños o de forma irregular', 'Carilla de resina indirecta'),
    ('Dientes pequeños o de forma irregular', 'Carilla de porcelana'),
    ('Pérdida de volumen o líneas de expresión', 'Toxina botulínica'),
    ('Pérdida de volumen o líneas de expresión', 'Ácido hialurónico (relleno)')
  ) as v (hallazgo, tratamiento)
  join public.hallazgos h on h.clinica_id = c and h.nombre = v.hallazgo and h.borrado_en is null
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (hallazgo_id, tratamiento_id) do nothing;

  insert into public.tratamiento_tarifa (clinica_id, tratamiento_id, tarifa_codigo)
  select c, t.id, v.codigo from (values
    ('Consulta diagnóstica', '1.1'),
    ('Radiografía', '2.1'),
    ('Radiografía panorámica', '2.3'),
    ('Estudio de ortodoncia', '2.5'),
    ('Fotografías clínicas', '1.4'),
    ('Limpieza con flúor', '7.1'),
    ('Limpieza con raspado', '7.3'),
    ('Sellante de fosas y fisuras', '7.4'),
    ('Raspado y alisado radicular', '9.2'),
    ('Cirugía periodontal', '9.3'),
    ('Resina simple', '3.3'),
    ('Resina compleja', '3.4'),
    ('Resina cervical', '3.6'),
    ('Reconstrucción por fractura', '3.11'),
    ('Provisional', '5.1.3.1'),
    ('Endodoncia en diente anterior', '4.1'),
    ('Endodoncia en premolar', '4.2'),
    ('Endodoncia en molar', '4.3'),
    ('Retratamiento de endodoncia', '4.1'),
    ('Pulpotomía', '4.4'),
    ('Poste y muñón', '5.1.2.1'),
    ('Corona de porcelana o zirconio', '5.1.1.5'),
    ('Corona de metal y porcelana', '5.1.1.4'),
    ('Corona metálica', '5.1.1.2'),
    ('Prótesis parcial removible', '5.2.1.1'),
    ('Prótesis total (dentadura completa)', '5.2.2.1'),
    ('Implante dental', '6.1'),
    ('Corona sobre implante', '6.11'),
    ('Sobredentadura sobre implantes', '6.5'),
    ('Extracción simple', '12.1'),
    ('Extracción compleja', '12.2'),
    ('Extracción de muela del juicio', '12.16'),
    ('Exposición de diente retenido', '12.15'),
    ('Ortodoncia con brackets metálicos', '10.10+24x10.1'),
    ('Ortodoncia con brackets estéticos', '10.11+24x10.2'),
    ('Alineadores transparentes (hasta 12)', '10.12'),
    ('Alineadores transparentes (hasta 25)', '10.13'),
    ('Control mensual de ortodoncia', '10.1'),
    ('Retenedor fijo', '10.6'),
    ('Retenedor removible', '10.7'),
    ('Remoción de aparatos de ortodoncia', '10.5'),
    ('Blanqueamiento en consultorio', '11.2'),
    ('Blanqueamiento en casa', '11.1'),
    ('Carilla de resina directa', '3.7'),
    ('Carilla de resina indirecta', '3.8'),
    ('Carilla de porcelana', '5.1.1.8'),
    ('Corona de acero para diente de leche', '8.2'),
    ('Mantenedor de espacio', '8.4'),
    ('Placa de descanso (miorrelajante)', '13.1')
  ) as v (tratamiento, codigo)
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (tratamiento_id, tarifa_codigo) do nothing;
end
$carga$;
revoke execute on function public.cargar_catalogo_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_catalogo_base(uuid) to service_role;

-- Los precios de Valores y las claves de dibujo de fábrica (la lista es la de src/lib/valores.ts).
create or replace function public.cargar_valores_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $valores$
begin
  insert into public.valores (clinica_id, tipo, subtipo, eje, orden, unidad, tratamiento_id, precio, dibujo)
  select clinica, v.tipo, v.subtipo, v.eje, v.orden, coalesce(t.unidad, v.unidad), t.id, null, v.dibujo
  from (values
    ('Ajustes oclusales', null::text, null::text, 1, 'unidad', null::text, null::text),
    ('Alargamiento coronario', null::text, null::text, 2, 'unidad', null::text, null::text),
    ('Alineadores invisibles', null::text, null::text, 3, 'unidad', null::text, null::text),
    ('Aparato de corrección removible', null::text, null::text, 4, 'unidad', null::text, null::text),
    ('Aparatos fijos', 'Brackets', 'Tipo', 5, 'cuotas', null::text, null::text),
    ('Aparatos fijos', 'Brackets metálicos', 'Tipo', 6, 'cuotas', 'Ortodoncia con brackets metálicos', null::text),
    ('Aparatos fijos', 'Brackets cerámicos', 'Tipo', 7, 'cuotas', 'Ortodoncia con brackets estéticos', null::text),
    ('Aparatos fijos linguales', null::text, null::text, 8, 'unidad', null::text, null::text),
    ('Apicectomía', null::text, null::text, 9, 'unidad', null::text, 'apicectomia'),
    ('Aplicación de flúor tópico', null::text, null::text, 10, 'unidad', null::text, null::text),
    ('Asesoramiento de comportamiento y manejo del estrés', null::text, null::text, 11, 'unidad', null::text, null::text),
    ('Blanqueamiento externo', null::text, null::text, 12, 'unidad', 'Blanqueamiento en consultorio', 'blanqueamiento'),
    ('Blanqueamiento interno', null::text, null::text, 13, 'unidad', null::text, 'blanqueamiento'),
    ('Carilla', null::text, null::text, 14, 'unidad', null::text, 'carilla'),
    ('Cirugía plástica periodontal', null::text, null::text, 15, 'unidad', null::text, null::text),
    ('Contención de ortodoncia', null::text, null::text, 16, 'unidad', null::text, null::text),
    ('Corona', null::text, null::text, 17, 'unidad', null::text, 'corona'),
    ('Corona provisional', null::text, null::text, 18, 'unidad', null::text, null::text),
    ('Destartraje (limpieza)', null::text, null::text, 19, 'unidad', 'Limpieza con raspado', null::text),
    ('Destartraje y Pulido radicular', null::text, null::text, 20, 'unidad', 'Raspado y alisado radicular', null::text),
    ('Elevación de seno maxilar', null::text, null::text, 21, 'unidad', null::text, null::text),
    ('Eliminación de bolsas periodontales', null::text, null::text, 22, 'unidad', null::text, null::text),
    ('Exodoncia/ Extracción', null::text, null::text, 23, 'unidad', 'Extracción simple', null::text),
    ('Exodoncia/ Extracción de tercer molar', null::text, null::text, 24, 'unidad', 'Extracción de muela del juicio', null::text),
    ('Ferulización', null::text, null::text, 25, 'unidad', null::text, 'ferulizacion'),
    ('Gingivectomía', null::text, null::text, 26, 'unidad', null::text, null::text),
    ('Gingivectomía con láser', null::text, null::text, 27, 'unidad', null::text, null::text),
    ('Guía quirúrgica', null::text, null::text, 28, 'unidad', null::text, null::text),
    ('Implante', null::text, null::text, 29, 'unidad', 'Implante dental', 'implante'),
    ('Implante en desdentados', 'Cerámica 2 implantes', 'Tipo', 30, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 3 implantes', 'Tipo', 31, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 4 implantes', 'Tipo', 32, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 5 implantes', 'Tipo', 33, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 6 implantes', 'Tipo', 34, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 7 implantes', 'Tipo', 35, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Cerámica 8 implantes', 'Tipo', 36, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 2 implantes', 'Tipo', 37, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 3 implantes', 'Tipo', 38, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 4 implantes', 'Tipo', 39, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 5 implantes', 'Tipo', 40, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 6 implantes', 'Tipo', 41, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 7 implantes', 'Tipo', 42, 'arcada', null::text, null::text),
    ('Implante en desdentados', 'Acrílico 8 implantes', 'Tipo', 43, 'arcada', null::text, null::text),
    ('Injerto de encía', null::text, null::text, 44, 'unidad', null::text, null::text),
    ('Instrucciones de higiene oral', null::text, null::text, 45, 'unidad', null::text, null::text),
    ('Mini-implantes de anclaje', null::text, null::text, 46, 'unidad', null::text, null::text),
    ('Montaje de modelos en articulador', null::text, null::text, 47, 'unidad', null::text, null::text),
    ('Onlay', null::text, null::text, 48, 'unidad', null::text, 'onlay'),
    ('Ortodoncia cosmética', null::text, null::text, 49, 'unidad', null::text, null::text),
    ('Ortodoncia Interceptiva', null::text, null::text, 50, 'unidad', null::text, null::text),
    ('Otro', null::text, null::text, 51, 'unidad', null::text, null::text),
    ('Plano oclusal', null::text, null::text, 52, 'unidad', null::text, null::text),
    ('Poste radicular', null::text, null::text, 53, 'unidad', 'Poste y muñón', 'poste'),
    ('Prótesis', 'Acrílico', 'Material', 54, 'arcada', null::text, 'protesis'),
    ('Prótesis', 'cromo cobalto', 'Material', 55, 'arcada', null::text, 'protesis'),
    ('Puente', null::text, null::text, 56, 'unidad', null::text, 'puente'),
    ('Puente adhesivo', null::text, null::text, 57, 'unidad', null::text, null::text),
    ('Puente provisional', null::text, null::text, 58, 'unidad', null::text, null::text),
    ('Reconstrucción del núcleo', '1', 'Número de caras', 59, 'diente', null::text, null::text),
    ('Reconstrucción del núcleo', '2', 'Número de caras', 60, 'diente', null::text, null::text),
    ('Reconstrucción del núcleo', '3', 'Número de caras', 61, 'diente', null::text, null::text),
    ('Reconstrucción del núcleo', '4', 'Número de caras', 62, 'diente', null::text, null::text),
    ('Reconstrucción del núcleo', '5', 'Número de caras', 63, 'diente', null::text, null::text),
    ('Regeneración ósea', null::text, null::text, 64, 'unidad', null::text, 'regeneracion_osea'),
    ('Remoción de implante', null::text, null::text, 65, 'unidad', null::text, null::text),
    ('Remoción de puente/ prótesis existente', null::text, null::text, 66, 'unidad', null::text, null::text),
    ('Restauración', '1', 'Número de caras', 67, 'diente', 'Resina simple', 'restauracion'),
    ('Restauración', '2', 'Número de caras', 68, 'diente', null::text, 'restauracion'),
    ('Restauración', '3', 'Número de caras', 69, 'diente', null::text, 'restauracion'),
    ('Restauración', '4', 'Número de caras', 70, 'diente', null::text, 'restauracion'),
    ('Restauración', '5', 'Número de caras', 71, 'diente', null::text, 'restauracion'),
    ('Restauración provisional', '1', 'Número de caras', 72, 'diente', null::text, null::text),
    ('Restauración provisional', '2', 'Número de caras', 73, 'diente', null::text, null::text),
    ('Restauración provisional', '3', 'Número de caras', 74, 'diente', null::text, null::text),
    ('Restauración provisional', '4', 'Número de caras', 75, 'diente', null::text, null::text),
    ('Restauración provisional', '5', 'Número de caras', 76, 'diente', null::text, null::text),
    ('Retratamiento endodóntico', '1', 'Conductos', 77, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '2', 'Conductos', 78, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '3', 'Conductos', 79, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '4', 'Conductos', 80, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '1', 'Conductos', 81, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '2', 'Conductos', 82, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '3', 'Conductos', 83, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '4', 'Conductos', 84, 'diente', null::text, 'conductos'),
    ('Tracción ortodóncica', null::text, null::text, 85, 'unidad', null::text, null::text),
    ('Tratamiento endodóntico', '1', 'Conductos', 86, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '2', 'Conductos', 87, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '3', 'Conductos', 88, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '4', 'Conductos', 89, 'diente', null::text, 'conductos')
  ) as v (tipo, subtipo, eje, orden, unidad, enlace, dibujo)
  left join public.tratamientos t
    on t.clinica_id = clinica and t.borrado_en is null and v.enlace is not null and t.nombre = v.enlace
  where not exists (
    select 1 from public.valores x
    where x.clinica_id = clinica and x.tipo = v.tipo and x.subtipo is not distinct from v.subtipo
  );

  -- Una fila que ya existía recibe su clave de dibujo una sola vez: la que ya la tiene no se pisa.
  update public.valores x set dibujo = v.dibujo
  from (values
    ('Apicectomía', null::text, null::text, 9, 'unidad', null::text, 'apicectomia'),
    ('Blanqueamiento externo', null::text, null::text, 12, 'unidad', 'Blanqueamiento en consultorio', 'blanqueamiento'),
    ('Blanqueamiento interno', null::text, null::text, 13, 'unidad', null::text, 'blanqueamiento'),
    ('Carilla', null::text, null::text, 14, 'unidad', null::text, 'carilla'),
    ('Corona', null::text, null::text, 17, 'unidad', null::text, 'corona'),
    ('Ferulización', null::text, null::text, 25, 'unidad', null::text, 'ferulizacion'),
    ('Implante', null::text, null::text, 29, 'unidad', 'Implante dental', 'implante'),
    ('Onlay', null::text, null::text, 48, 'unidad', null::text, 'onlay'),
    ('Poste radicular', null::text, null::text, 53, 'unidad', 'Poste y muñón', 'poste'),
    ('Prótesis', 'Acrílico', 'Material', 54, 'arcada', null::text, 'protesis'),
    ('Prótesis', 'cromo cobalto', 'Material', 55, 'arcada', null::text, 'protesis'),
    ('Puente', null::text, null::text, 56, 'unidad', null::text, 'puente'),
    ('Regeneración ósea', null::text, null::text, 64, 'unidad', null::text, 'regeneracion_osea'),
    ('Restauración', '1', 'Número de caras', 67, 'diente', 'Resina simple', 'restauracion'),
    ('Restauración', '2', 'Número de caras', 68, 'diente', null::text, 'restauracion'),
    ('Restauración', '3', 'Número de caras', 69, 'diente', null::text, 'restauracion'),
    ('Restauración', '4', 'Número de caras', 70, 'diente', null::text, 'restauracion'),
    ('Restauración', '5', 'Número de caras', 71, 'diente', null::text, 'restauracion'),
    ('Retratamiento endodóntico', '1', 'Conductos', 77, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '2', 'Conductos', 78, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '3', 'Conductos', 79, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico', '4', 'Conductos', 80, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '1', 'Conductos', 81, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '2', 'Conductos', 82, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '3', 'Conductos', 83, 'diente', null::text, 'conductos'),
    ('Retratamiento endodóntico con remoción de instrumento', '4', 'Conductos', 84, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '1', 'Conductos', 86, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '2', 'Conductos', 87, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '3', 'Conductos', 88, 'diente', null::text, 'conductos'),
    ('Tratamiento endodóntico', '4', 'Conductos', 89, 'diente', null::text, 'conductos')
  ) as v (tipo, subtipo, eje, orden, unidad, enlace, dibujo)
  where x.clinica_id = clinica and x.tipo = v.tipo and x.subtipo is not distinct from v.subtipo and x.borrado_en is null and x.dibujo is null;
end
$valores$;
revoke execute on function public.cargar_valores_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_valores_base(uuid) to service_role;

-- 6. Las clínicas que YA tienen catálogo. Aquí NO se vuelve a correr la carga base: esa busca por nombre y, si la clínica renombró "Caries" a "Caries dental",
--    crearía otra "Caries" (y otra "Resina simple", con precio de ejemplo) y dejaría la renombrada sin pestaña. Esta función hace solo lo seguro:
--    (a) agrega los hallazgos NUEVOS de esta versión si no existe ya uno con ese nombre (borrado o no: lo que la clínica borró no se revive),
--    (b) clasifica (pestaña, opción, clave de dibujo) SOLO a los que conservan su nombre de fábrica y todavía no tienen pestaña,
--    (c) pone la clave de dibujo a los tratamientos que conservan su nombre de fábrica y no la tienen. Nunca crea tratamientos ni hallazgos viejos de fábrica.
--    Un hallazgo renombrado queda sin clasificar (la pantalla lo muestra en "Otro") y el doctor lo clasifica desde Tratamientos > Hallazgos.
create or replace function public.actualizar_catalogo_existente(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $act$
declare c uuid := clinica;
begin
  with nuevos as (
    insert into public.hallazgos (clinica_id, grupo, nombre, usa_dientes, usa_caras, texto_paciente, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
    select c, v.grupo, v.nombre, v.usa_dientes, v.usa_caras, v.texto, v.pestana, v.opcion_tipo, v.opciones, v.dibujo, v.libre, v.dientes_opcionales, v.caras_opcionales from (values
    ('Dientes', 'Diente muy destruido', true, false, 'Es un diente que perdió una parte tan grande de su estructura, por caries, por golpes o por restauraciones muy extensas, que ya queda poco para sostener un arreglo. A veces todavía se puede reconstruir con un poste y una corona, y otras veces es más seguro retirarlo. El dentista lo decide con una radiografía, viendo cuánta raíz sana queda y si el diente aguantaría las fuerzas de la masticación.', 'caries_fracturas'::text, null::text, '{}'::text[], 'destruido', false, false, false),
    ('Encías', 'Agrandamiento de la encía (hiperplasia gingival)', true, false, 'Es cuando la encía crece más de lo normal y cubre una parte mayor del diente, con una forma abultada o redondeada. Puede deberse a la inflamación por placa, a cambios hormonales o al efecto secundario de algunos medicamentos. Además de afectar la apariencia, dificulta la limpieza y favorece que la inflamación continúe. El dentista busca la causa y, según el caso, indica una limpieza profunda o una pequeña cirugía para recortar el exceso.', 'encias_hueso'::text, null::text, '{}'::text[], 'hiperplasia', false, false, false),
    ('Encías', 'Seno maxilar bajo (neumatizado)', true, false, 'El seno maxilar es un espacio con aire dentro del hueso de la mejilla, justo encima de las muelas superiores. En algunas personas ese espacio es muy grande o baja hasta quedar muy cerca de las raíces, y deja poco hueso para colocar un implante. Se detecta en radiografías y tomografías. Si falta hueso, existen procedimientos para levantar el piso del seno y ganar espacio, que el dentista le explicará en su caso.', 'encias_hueso'::text, null::text, '{}'::text[], 'seno', false, false, false),
    ('Dientes', 'Lesión en la punta de la raíz (lesión apical)', true, false, 'Es una zona oscura que se ve en la radiografía alrededor de la punta de la raíz, y que indica que hay una infección o inflamación en el hueso de esa zona, casi siempre porque el nervio del diente se dañó. A veces no duele y se descubre en un control. Puede ser leve, moderada o severa según su tamaño. Suele tratarse con una endodoncia o con un retratamiento, y se vigila con radiografías hasta que el hueso se recupere.', 'endodoncia'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'lesion_apical', false, false, false),
    ('Dientes', 'Instrumento roto en el conducto', true, false, 'Durante una endodoncia se usan limas muy finas para limpiar el interior de la raíz. En raras ocasiones una de ellas se quiebra y un pedacito queda dentro del conducto. No siempre causa problemas, pero puede impedir limpiar bien esa zona. El dentista lo ve en la radiografía y valora si se puede retirar, rodear con el tratamiento o dejarlo bajo control, según el estado del diente y de la raíz.', 'endodoncia'::text, null::text, '{}'::text[], 'instrumento', false, false, false),
    ('Dientes', 'Reabsorción de la raíz', true, false, 'La reabsorción es una pérdida progresiva de parte de la raíz, como si el propio cuerpo la fuera desgastando desde afuera o desde adentro. Puede producirse por golpes, por una infección, por movimientos de ortodoncia o sin causa clara, y al inicio casi no da síntomas. Se identifica en radiografías. Según su ubicación y su avance, puede ser posible detenerla con tratamiento, o puede ser necesario valorar otras opciones para el diente.', 'endodoncia'::text, 'ubicacion', array['externo', 'interno']::text[], 'reabsorcion', false, false, false),
    ('Tratamientos previos', 'Implante existente', true, false, 'Un implante es un tornillo de titanio que se colocó en el hueso para reemplazar la raíz de un diente. Con buen cuidado puede durar muchos años, pero igual que un diente natural necesita higiene y controles. Aquí se anota cómo se encuentra: si está bien, si quedó en una posición poco favorable o si hay pérdida de hueso o retracción de la encía a su alrededor, que son señales que el dentista debe vigilar o tratar a tiempo.', 'ausentes_implantes'::text, 'estado', array['ok', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida']::text[], 'implante', false, false, false),
    ('Ausencias y espacios', 'Diente impactado con infección', true, false, 'Un diente impactado es el que no logró salir a su lugar y quedó encerrado en el hueso o en la encía. Cuando además se infecta, es común notar dolor, inflamación, mal sabor o dificultad para abrir la boca, aunque a veces solo se descubre en la radiografía. La infección puede extenderse a los tejidos vecinos, por eso conviene atenderla pronto. Lo habitual es retirar el diente o liberar su zona, y el dentista lo valora en su caso.', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado_infectado', false, false, false),
    ('Tratamientos previos', 'Restauración existente', true, true, 'Una restauración es el material con el que se reparó un diente antes, como una resina o una amalgama. Aquí se anota cómo se encuentra hoy, y en qué caras del diente está, para dar seguimiento a las que están bien y programar el cambio de las que presentan algún problema, como filtración, desgaste, fractura, cambio de color o una apariencia que ya no es la ideal.', 'operatoria_color'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'restauracion', false, false, false),
    ('Tratamientos previos', 'Poste dentro de la raíz', true, false, 'Un poste es una pequeña varilla que se coloca dentro de la raíz de un diente con endodoncia para sostener la reconstrucción de la parte que se perdió. Si está bien ajustado, ayuda a que el diente resista la masticación. Si se afloja, se quiebra o queda con filtraciones, el diente puede fracturarse o infectarse. Aquí se anota cuál es su estado, para decidir si basta con vigilarlo o conviene rehacerlo.', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'poste', false, false, false),
    ('Tratamientos previos', 'Dientes unidos con férula (ferulización)', true, false, 'La ferulización consiste en unir dos o más dientes entre sí con un alambre fino y un material del color del diente, para que se sostengan unos a otros cuando alguno tiene movilidad, por ejemplo por pérdida de hueso. Con el tiempo puede aflojarse o acumular placa y sarro en los espacios. Aquí se anota si se encuentra en buen estado o si presenta problemas, para decidir si se mantiene, se repara o se cambia.', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'ferulizacion', false, false, false),
    ('Tratamientos previos', 'Carilla existente', true, false, 'Una carilla es una lámina delgada de porcelana o resina que se coloca sobre la cara visible de un diente para mejorar su forma, tamaño o color. Con los años puede despegarse, mancharse en los bordes, desgastarse o quebrarse. Aquí se anota cómo se encuentra cada una, para saber si basta con controlarla o si conviene repararla o reemplazarla.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'carilla', false, false, false),
    ('Tratamientos previos', 'Corona existente', true, false, 'Una corona es una funda que cubre todo el diente por encima de la encía, para protegerlo y devolverle su forma y su fuerza. Puede ser de metal, de porcelana o de ambos. Con el tiempo pueden aparecer caries en el borde, desgaste, fracturas, oscurecimiento o una apariencia poco estética. Aquí se anota el estado de cada una, para decidir si se deja en control o se reemplaza.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'corona', false, false, false),
    ('Tratamientos previos', 'Onlay existente', true, false, 'Un onlay es una restauración fuerte, hecha en laboratorio, que cubre una parte importante de la superficie de masticación de una muela sin necesidad de cubrir el diente completo. Con el paso del tiempo puede filtrarse en los bordes, desgastarse, fracturarse o cambiar de color. Aquí se anota cómo está cada uno, para saber si se mantiene en control o si es mejor repararlo o cambiarlo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'onlay', false, false, false),
    ('Tratamientos previos', 'Puente existente', true, false, 'Un puente reemplaza uno o varios dientes ausentes apoyándose en los dientes de los lados, que se tallan para sostenerlo. Con los años puede aparecer caries en los dientes que lo sostienen, desgaste, fracturas o problemas de encía y de color. Aquí se anota cómo se encuentra, para decidir si se deja en control o si conviene rehacerlo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'puente', false, false, false),
    ('Tratamientos previos', 'Prótesis existente', true, false, 'Una prótesis es un aparato que repone varios dientes o todos los dientes que faltan, y puede ser removible o fija. Con el uso se desgasta, se fractura, se afloja o deja de ajustar bien, porque la encía y el hueso cambian con los años. Aquí se anota cómo está la que usa hoy, para saber si necesita reparación, un ajuste o un reemplazo.', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'protesis', false, false, false),
    ('Otros', 'Otro diagnóstico', true, false, 'Es un diagnóstico que no aparece en la lista, y que el dentista anotó con un nombre propio. Puede referirse a uno o varios dientes, o a la boca en general, y trae sus observaciones para que usted entienda qué se encontró y por qué importa. Si tiene dudas sobre este punto, el dentista se lo explicará con más detalle durante la consulta.', 'otro'::text, null::text, '{}'::text[], null::text, true, false, false)
    ) as v (grupo, nombre, usa_dientes, usa_caras, texto, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
    where not exists (select 1 from public.hallazgos x where x.clinica_id = c and x.nombre = v.nombre)
    returning id, nombre
  )
  -- Los tratamientos sugeridos de los hallazgos recién agregados (los que existan con su nombre de fábrica y sigan vivos).
  insert into public.hallazgo_tratamiento (clinica_id, hallazgo_id, tratamiento_id)
  select c, n.id, t.id from (values
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en diente anterior'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en premolar'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Endodoncia en molar'),
    ('Lesión en la punta de la raíz (lesión apical)', 'Retratamiento de endodoncia'),
    ('Instrumento roto en el conducto', 'Retratamiento de endodoncia'),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'Cirugía periodontal'),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'Limpieza con raspado'),
    ('Diente impactado con infección', 'Extracción compleja'),
    ('Diente impactado con infección', 'Exposición de diente retenido')
  ) as v (hallazgo, tratamiento)
  join nuevos n on n.nombre = v.hallazgo
  join public.tratamientos t on t.clinica_id = c and t.nombre = v.tratamiento and t.borrado_en is null
  on conflict (hallazgo_id, tratamiento_id) do nothing;

  update public.hallazgos h set pestana = v.pestana, opcion_tipo = v.opcion_tipo, opciones = v.opciones, dibujo = coalesce(h.dibujo, v.dibujo), libre = v.libre,
    usa_dientes = h.usa_dientes or v.dientes_opcionales, dientes_opcionales = v.dientes_opcionales, caras_opcionales = v.caras_opcionales and h.usa_caras -- una clínica con ese hallazgo sin caras no rompe el check: solo se queda sin caras opcionales
  from (values
    ('Caries', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Mancha blanca (caries incipiente)', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Restauración filtrada o en mal estado', 'operatoria_color'::text, null::text, '{}'::text[], 'restauracion_mala', false, false, false),
    ('Diente fracturado o fisurado', 'caries_fracturas'::text, 'ubicacion', array['corona', 'raiz']::text[], 'fractura', false, false, true),
    ('Desgaste dental', 'caries_fracturas'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'desgaste', false, false, true),
    ('Desgaste en el cuello del diente', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Sensibilidad dental', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Cambio de color del diente', 'operatoria_color'::text, null::text, '{}'::text[], 'color', false, false, false),
    ('Nervio inflamado (pulpitis)', 'endodoncia'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Nervio sin vida (necrosis pulpar)', 'endodoncia'::text, null::text, '{}'::text[], 'necrosis', false, false, false),
    ('Infección en la raíz (absceso)', 'endodoncia'::text, null::text, '{}'::text[], 'lesion_apical', false, false, false),
    ('Diente con tratamiento de nervio previo', 'endodoncia'::text, 'estado', array['aceptable', 'no_aceptable']::text[], 'conductos', false, false, false),
    ('Raíz remanente', 'caries_fracturas'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente con movilidad', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, false, false),
    ('Corona o puente en mal estado', 'rehabilitacion'::text, null::text, '{}'::text[], 'corona_mala', false, false, false),
    ('Caries en diente de leche', 'caries_fracturas'::text, null::text, '{}'::text[], 'caries', false, false, false),
    ('Diente ausente', 'ausentes_implantes'::text, null::text, '{}'::text[], 'ausente', false, false, false),
    ('Diente retenido o impactado', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado', false, false, false),
    ('Tercer molar (muela del juicio)', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente de más (supernumerario)', 'ausentes_implantes'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Placa y sarro', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Gingivitis', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], null::text, false, true, false),
    ('Periodontitis', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'hueso', false, true, false),
    ('Recesión de encía', 'encias_hueso'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'recesion', false, false, false),
    ('Sonrisa gingival', 'encias_hueso'::text, null::text, '{}'::text[], 'sonrisa_gingival', false, false, false),
    ('Apiñamiento dental', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Espacios entre dientes (diastema)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente rotado (giroversión)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase I', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase II', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Maloclusión Clase III', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida abierta', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida profunda', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida cruzada anterior', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Mordida cruzada posterior', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Resalte aumentado', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Desvío de la línea media', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Bruxismo', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Trastorno de la articulación (ATM)', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Perfil facial', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Dientes pequeños o de forma irregular', 'operatoria_color'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Pérdida de volumen o líneas de expresión', 'ortodoncia_rostro_atm'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Lesión en tejidos blandos', 'otro'::text, null::text, '{}'::text[], null::text, false, false, false),
    ('Diente muy destruido', 'caries_fracturas'::text, null::text, '{}'::text[], 'destruido', false, false, false),
    ('Agrandamiento de la encía (hiperplasia gingival)', 'encias_hueso'::text, null::text, '{}'::text[], 'hiperplasia', false, false, false),
    ('Seno maxilar bajo (neumatizado)', 'encias_hueso'::text, null::text, '{}'::text[], 'seno', false, false, false),
    ('Lesión en la punta de la raíz (lesión apical)', 'endodoncia'::text, 'grado', array['leve', 'moderado', 'severo']::text[], 'lesion_apical', false, false, false),
    ('Instrumento roto en el conducto', 'endodoncia'::text, null::text, '{}'::text[], 'instrumento', false, false, false),
    ('Reabsorción de la raíz', 'endodoncia'::text, 'ubicacion', array['externo', 'interno']::text[], 'reabsorcion', false, false, false),
    ('Implante existente', 'ausentes_implantes'::text, 'estado', array['ok', 'mal_posicionado', 'con_perdida_osea', 'con_encia_retraida']::text[], 'implante', false, false, false),
    ('Diente impactado con infección', 'ausentes_implantes'::text, null::text, '{}'::text[], 'impactado_infectado', false, false, false),
    ('Restauración existente', 'operatoria_color'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'restauracion', false, false, false),
    ('Poste dentro de la raíz', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'poste', false, false, false),
    ('Dientes unidos con férula (ferulización)', 'operatoria_color'::text, 'estado', array['ok', 'deficiente']::text[], 'ferulizacion', false, false, false),
    ('Carilla existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'carilla', false, false, false),
    ('Corona existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'corona', false, false, false),
    ('Onlay existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'onlay', false, false, false),
    ('Puente existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'puente', false, false, false),
    ('Prótesis existente', 'rehabilitacion'::text, 'estado', array['ok', 'con_filtracion', 'con_desgaste', 'con_fractura', 'con_color', 'poco_estetico']::text[], 'protesis', false, false, false),
    ('Otro diagnóstico', 'otro'::text, null::text, '{}'::text[], null::text, true, false, false)
  ) as v (nombre, pestana, opcion_tipo, opciones, dibujo, libre, dientes_opcionales, caras_opcionales)
  where h.clinica_id = c and h.nombre = v.nombre and h.borrado_en is null and h.pestana is null;

  update public.tratamientos t set dibujo = v.dibujo
  from (values
    ('Resina simple', 'restauracion'),
    ('Resina compleja', 'restauracion'),
    ('Resina cervical', 'restauracion'),
    ('Reconstrucción por fractura', 'restauracion'),
    ('Endodoncia en diente anterior', 'conductos'),
    ('Endodoncia en premolar', 'conductos'),
    ('Endodoncia en molar', 'conductos'),
    ('Retratamiento de endodoncia', 'conductos'),
    ('Poste y muñón', 'poste'),
    ('Corona de porcelana o zirconio', 'corona'),
    ('Corona de metal y porcelana', 'corona'),
    ('Corona metálica', 'corona'),
    ('Prótesis parcial removible', 'protesis'),
    ('Prótesis total (dentadura completa)', 'protesis'),
    ('Implante dental', 'implante'),
    ('Corona sobre implante', 'corona'),
    ('Extracción simple', 'extraccion'),
    ('Extracción compleja', 'extraccion'),
    ('Extracción de muela del juicio', 'extraccion'),
    ('Blanqueamiento en consultorio', 'blanqueamiento'),
    ('Blanqueamiento en casa', 'blanqueamiento'),
    ('Carilla de resina directa', 'carilla'),
    ('Carilla de resina indirecta', 'carilla'),
    ('Carilla de porcelana', 'carilla'),
    ('Corona de acero para diente de leche', 'corona')
  ) as v (nombre, dibujo)
  where t.clinica_id = c and t.nombre = v.nombre and t.borrado_en is null and t.dibujo is null;
end
$act$;
revoke execute on function public.actualizar_catalogo_existente(uuid) from public, anon, authenticated;
grant execute on function public.actualizar_catalogo_existente(uuid) to service_role;

do $carga$
declare c uuid;
begin
  for c in select id from public.clinicas where borrado_en is null and exists (select 1 from public.hallazgos h where h.clinica_id = clinicas.id) loop
    perform public.actualizar_catalogo_existente(c);
    perform public.cargar_valores_base(c); -- sus filas ya existen: solo reciben la clave de dibujo que les falta
  end loop;
end
$carga$;
