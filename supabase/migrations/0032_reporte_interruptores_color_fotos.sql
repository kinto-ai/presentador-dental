-- Tanda 9 (paso Documento): qué entra al documento de cada plan (interruptores), su color y la página de fotos del paciente.
-- Aditiva: las columnas nuevas son opcionales o traen un valor por defecto que deja el documento igual que antes, así que la app publicada (1.3.0) sigue insertando y leyendo sin conocerlas.
-- Es contenido del plan: lo que se aprobó es lo que se envía. Un cambio aquí en un plan por aprobar o aprobado lo devuelve a borrador y sube contenido_version (igual que un descuento o los
-- anexos); en uno ya enviado la regla de "solo estado y borrado" lo rechaza. Por eso el PDF que se envía, se descarga o abre el paciente nunca puede ser uno distinto del que se aprobó.

-- 1. Interruptores (jsonb: lo que falta vale "prendido"), color propio del plan (#RRGGBB; vacío = el de la clínica) y formato y título de la página de fotos (sin formato no hay página).
alter table public.planes add column reporte jsonb not null default '{}'::jsonb;
alter table public.planes add constraint planes_reporte_valido check (jsonb_typeof(reporte) = 'object' and pg_column_size(reporte) <= 2000);
alter table public.planes add column color_documento text;
alter table public.planes add constraint planes_color_documento_hex check (color_documento is null or color_documento ~ '^#[0-9A-Fa-f]{6}$');
alter table public.planes add column fotos_formato text;
alter table public.planes add constraint planes_fotos_formato_valido check (fotos_formato is null or fotos_formato in ('tres_columna', 'seis_dos_columnas', 'juego_clinico', 'diseno_sonrisa'));
alter table public.planes add column fotos_titulo text;
alter table public.planes add constraint planes_fotos_titulo_valido check (fotos_titulo is null or (btrim(fotos_titulo) <> '' and length(fotos_titulo) <= 60));

-- 2. Las fotos del paciente: una fila por casilla (0 a 6). El archivo vive en el bucket privado fotos-pacientes; la ruta empieza por la clínica y termina en .jpg, .png o .webp.
create table public.plan_fotos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null,
  casilla smallint not null check (casilla between 0 and 6),
  ruta text not null check (ruta ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
  descripcion text check (descripcion is null or length(descripcion) <= 80),
  creado_en timestamptz not null default now(),
  borrado_en timestamptz,
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id),
  constraint plan_fotos_en_su_carpeta check (starts_with(ruta, clinica_id::text || '/'))
);
create unique index plan_fotos_una_por_casilla on public.plan_fotos (plan_id, casilla) where borrado_en is null;
create index on public.plan_fotos (clinica_id, plan_id);

create trigger plan_fotos_bitacora after insert or update on public.plan_fotos for each row execute function public.registrar_bitacora();
create trigger plan_fotos_borrar_suave before delete on public.plan_fotos for each row execute function public.borrar_suave();
alter table public.plan_fotos enable row level security;
create policy plan_fotos_ver on public.plan_fotos for select to authenticated using (public.es_miembro(clinica_id));
create policy plan_fotos_sumar on public.plan_fotos for insert to authenticated with check (public.es_miembro(clinica_id));
create policy plan_fotos_editar on public.plan_fotos for update to authenticated using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id));
revoke all on public.plan_fotos from anon, authenticated;
grant select, insert, update on public.plan_fotos to authenticated;
-- Un plan enviado no se toca por dentro (sus fotos tampoco) y tocarlas en un plan por aprobar o aprobado lo devuelve a borrador.
create trigger plan_fotos_plan_cerrado before insert or update on public.plan_fotos for each row execute function public.bloquear_plan_cerrado('plan_id');
-- Una foto no pasa a otro plan (sacarla de uno aprobado sin devolverlo a borrador): igual que diagnosticos y ortodoncia desde la 0013, que la función solo compara plan_id.
-- clinica_id no se puede cambiar ni apuntar a otra clínica por la misma razón que en esas tablas: la clave foránea (plan_id, clinica_id) obliga a que sea la del plan, y el check plan_fotos_en_su_carpeta
-- obliga a que la ruta del archivo empiece por esa clínica. Las políticas RLS exigen además que quien escribe sea miembro de ella.
create trigger plan_fotos_no_cambia_de_plan before update on public.plan_fotos for each row execute function public.no_cambia_de_plan();
create trigger plan_fotos_vuelve_a_borrador after insert or update on public.plan_fotos for each row execute function public.plan_vuelve_a_borrador('plan_id');

-- 3. Almacén de las fotos: un bucket PRIVADO aparte del de logos y firmas (datos de salud). El primer tramo de la ruta es la clínica y de ahí sale el permiso: solo sus miembros leen y suben.
--    Sin dirección pública, y sin política de borrar ni reemplazar: igual que el bucket de archivos, la app solo suma (una foto quitada del plan deja de salir, su archivo se retira por la administración).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-pacientes', 'fotos-pacientes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy fotos_pacientes_ver on storage.objects for select to authenticated
  using (bucket_id = 'fotos-pacientes' and public.es_miembro_de_carpeta(name));
create policy fotos_pacientes_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-pacientes' and public.es_miembro_de_carpeta(name));

-- 4. planes_guardia: sale lo mismo que en 0031; solo suma los cuatro campos nuevos a lo que cuenta como contenido.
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
  cambio_contenido := (new.nombre, new.paciente_id, new.vigencia_dias, new.descuento_nombre, new.descuento_tipo, new.descuento_valor, new.anexos_elegidos, new.texto_total,
                       new.reporte, new.color_documento, new.fotos_formato, new.fotos_titulo)
    is distinct from (old.nombre, old.paciente_id, old.vigencia_dias, old.descuento_nombre, old.descuento_tipo, old.descuento_valor, old.anexos_elegidos, old.texto_total,
                      old.reporte, old.color_documento, old.fotos_formato, old.fotos_titulo);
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

-- 5. Versionar un plan enviado copia las columnas una por una: sale lo mismo que en 0031, más los interruptores, el color, el formato y título de las fotos, y las fotos mismas.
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

  insert into public.diagnosticos (clinica_id, plan_id, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en)
  select clinica_id, nuevo, hallazgo_id, dientes, caras, observaciones, nota_interna, opcion, nombre_libre, orden, creado_en from public.diagnosticos where plan_id = origen and borrado_en is null;
  insert into public.ortodoncia (clinica_id, plan_id, clase, problemas, perfil, atm, cara_inferior, observaciones)
  select clinica_id, nuevo, clase, problemas, perfil, atm, cara_inferior, observaciones from public.ortodoncia where plan_id = origen and borrado_en is null;
  -- Las fotos del paciente: filas nuevas que apuntan a los mismos archivos privados (el archivo no se copia; el plan enviado conserva su PDF con las fotos incrustadas).
  insert into public.plan_fotos (clinica_id, plan_id, casilla, ruta, descripcion)
  select clinica_id, nuevo, casilla, ruta, descripcion from public.plan_fotos where plan_id = origen and borrado_en is null;
  return nuevo;
end
$$;
