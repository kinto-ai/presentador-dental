-- Valores: precios de la clínica por tipo y subtipo. El paso Plan copia este precio al elegir el subtipo.
-- Quién edita: solo el doctor (igual que el catálogo). Un precio vacío es "Sin precio"; si hay número, es mayor que cero.
-- La lista es la que se vio en el sistema de referencia. Regla: una fila ligada a un tratamiento del catálogo (tratamiento_id) NO guarda precio propio,
-- su precio ES tratamientos.precio (un solo lugar, no se desincroniza). Solo las filas sin enlace usan valores.precio (lo obliga el check de la tabla).
-- La carga no reemplaza lo que ya existe ni revive lo que la clínica borró.

create table public.valores (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  tipo text not null check (btrim(tipo) <> ''),
  subtipo text check (subtipo is null or btrim(subtipo) <> ''),
  eje text check (eje is null or btrim(eje) <> ''),
  orden int not null check (orden >= 0),
  unidad text not null check (unidad in ('unidad', 'diente', 'arcada', 'cuotas')),
  precio int check (precio is null or (precio > 0 and precio <= 999999999)),
  tratamiento_id uuid,
  borrado_en timestamptz,
  unique (id, clinica_id),
  foreign key (tratamiento_id, clinica_id) references public.tratamientos (id, clinica_id),
  check (tratamiento_id is null or precio is null)
);

create unique index valores_tipo_unico on public.valores (clinica_id, tipo) where subtipo is null and borrado_en is null;
create unique index valores_subtipo_unico on public.valores (clinica_id, tipo, subtipo) where subtipo is not null and borrado_en is null;
create index valores_clinica on public.valores (clinica_id, orden);

create trigger valores_bitacora after insert or update on public.valores
  for each row execute function public.registrar_bitacora();
create trigger valores_borrar_suave before delete on public.valores
  for each row execute function public.borrar_suave();

alter table public.valores enable row level security;
create policy valores_ver on public.valores for select to authenticated using (public.es_miembro(clinica_id));
create policy valores_sumar on public.valores for insert to authenticated with check (public.es_doctor(clinica_id));
create policy valores_editar on public.valores for update to authenticated
  using (public.es_doctor(clinica_id)) with check (public.es_doctor(clinica_id));

revoke all on public.valores from anon, authenticated;
grant select, insert, update on public.valores to authenticated;

-- tipo, subtipo, eje, orden, unidad, enlace (nombre del tratamiento del catálogo, si hay uno inequívoco; el precio no se copia: se lee del catálogo).
create function public.cargar_valores_base(clinica uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.valores (clinica_id, tipo, subtipo, eje, orden, unidad, tratamiento_id, precio)
  select clinica, v.tipo, v.subtipo, v.eje, v.orden, coalesce(t.unidad, v.unidad), t.id, null
  from (values
    ('Ajustes oclusales', null::text, null::text, 1, 'unidad', null::text),
    ('Alargamiento coronario', null, null, 2, 'unidad', null),
    ('Alineadores invisibles', null, null, 3, 'unidad', null),
    ('Aparato de corrección removible', null, null, 4, 'unidad', null),
    ('Aparatos fijos', 'Brackets', 'Tipo', 5, 'cuotas', null),
    ('Aparatos fijos', 'Brackets metálicos', 'Tipo', 6, 'cuotas', 'Ortodoncia con brackets metálicos'),
    ('Aparatos fijos', 'Brackets cerámicos', 'Tipo', 7, 'cuotas', 'Ortodoncia con brackets estéticos'),
    ('Aparatos fijos linguales', null, null, 8, 'unidad', null),
    ('Apicectomía', null, null, 9, 'unidad', null),
    ('Aplicación de flúor tópico', null, null, 10, 'unidad', null),
    ('Asesoramiento de comportamiento y manejo del estrés', null, null, 11, 'unidad', null),
    ('Blanqueamiento externo', null, null, 12, 'unidad', 'Blanqueamiento en consultorio'),
    ('Blanqueamiento interno', null, null, 13, 'unidad', null),
    ('Carilla', null, null, 14, 'unidad', null),
    ('Cirugía plástica periodontal', null, null, 15, 'unidad', null),
    ('Contención de ortodoncia', null, null, 16, 'unidad', null),
    ('Corona', null, null, 17, 'unidad', null),
    ('Corona provisional', null, null, 18, 'unidad', null),
    ('Destartraje (limpieza)', null, null, 19, 'unidad', 'Limpieza con raspado'),
    ('Destartraje y Pulido radicular', null, null, 20, 'unidad', 'Raspado y alisado radicular'),
    ('Elevación de seno maxilar', null, null, 21, 'unidad', null),
    ('Eliminación de bolsas periodontales', null, null, 22, 'unidad', null),
    ('Exodoncia/ Extracción', null, null, 23, 'unidad', 'Extracción simple'),
    ('Exodoncia/ Extracción de tercer molar', null, null, 24, 'unidad', 'Extracción de muela del juicio'),
    ('Ferulización', null, null, 25, 'unidad', null),
    ('Gingivectomía', null, null, 26, 'unidad', null),
    ('Gingivectomía con láser', null, null, 27, 'unidad', null),
    ('Guía quirúrgica', null, null, 28, 'unidad', null),
    ('Implante', null, null, 29, 'unidad', 'Implante dental'),
    ('Implante en desdentados', 'Cerámica 2 implantes', 'Tipo', 30, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 3 implantes', 'Tipo', 31, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 4 implantes', 'Tipo', 32, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 5 implantes', 'Tipo', 33, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 6 implantes', 'Tipo', 34, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 7 implantes', 'Tipo', 35, 'arcada', null),
    ('Implante en desdentados', 'Cerámica 8 implantes', 'Tipo', 36, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 2 implantes', 'Tipo', 37, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 3 implantes', 'Tipo', 38, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 4 implantes', 'Tipo', 39, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 5 implantes', 'Tipo', 40, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 6 implantes', 'Tipo', 41, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 7 implantes', 'Tipo', 42, 'arcada', null),
    ('Implante en desdentados', 'Acrílico 8 implantes', 'Tipo', 43, 'arcada', null),
    ('Injerto de encía', null, null, 44, 'unidad', null),
    ('Instrucciones de higiene oral', null, null, 45, 'unidad', null),
    ('Mini-implantes de anclaje', null, null, 46, 'unidad', null),
    ('Montaje de modelos en articulador', null, null, 47, 'unidad', null),
    ('Onlay', null, null, 48, 'unidad', null),
    ('Ortodoncia cosmética', null, null, 49, 'unidad', null),
    ('Ortodoncia Interceptiva', null, null, 50, 'unidad', null),
    ('Otro', null, null, 51, 'unidad', null),
    ('Plano oclusal', null, null, 52, 'unidad', null),
    ('Poste radicular', null, null, 53, 'unidad', 'Poste y muñón'),
    ('Prótesis', 'Acrílico', 'Material', 54, 'arcada', null),
    ('Prótesis', 'cromo cobalto', 'Material', 55, 'arcada', null),
    ('Puente', null, null, 56, 'unidad', null),
    ('Puente adhesivo', null, null, 57, 'unidad', null),
    ('Puente provisional', null, null, 58, 'unidad', null),
    ('Reconstrucción del núcleo', '1', 'Número de caras', 59, 'diente', null),
    ('Reconstrucción del núcleo', '2', 'Número de caras', 60, 'diente', null),
    ('Reconstrucción del núcleo', '3', 'Número de caras', 61, 'diente', null),
    ('Reconstrucción del núcleo', '4', 'Número de caras', 62, 'diente', null),
    ('Reconstrucción del núcleo', '5', 'Número de caras', 63, 'diente', null),
    ('Regeneración ósea', null, null, 64, 'unidad', null),
    ('Remoción de implante', null, null, 65, 'unidad', null),
    ('Remoción de puente/ prótesis existente', null, null, 66, 'unidad', null),
    ('Restauración', '1', 'Número de caras', 67, 'diente', 'Resina simple'),
    ('Restauración', '2', 'Número de caras', 68, 'diente', null),
    ('Restauración', '3', 'Número de caras', 69, 'diente', null),
    ('Restauración', '4', 'Número de caras', 70, 'diente', null),
    ('Restauración', '5', 'Número de caras', 71, 'diente', null),
    ('Restauración provisional', '1', 'Número de caras', 72, 'diente', null),
    ('Restauración provisional', '2', 'Número de caras', 73, 'diente', null),
    ('Restauración provisional', '3', 'Número de caras', 74, 'diente', null),
    ('Restauración provisional', '4', 'Número de caras', 75, 'diente', null),
    ('Restauración provisional', '5', 'Número de caras', 76, 'diente', null),
    ('Retratamiento endodóntico', '1', 'Conductos', 77, 'diente', null),
    ('Retratamiento endodóntico', '2', 'Conductos', 78, 'diente', null),
    ('Retratamiento endodóntico', '3', 'Conductos', 79, 'diente', null),
    ('Retratamiento endodóntico', '4', 'Conductos', 80, 'diente', null),
    ('Retratamiento endodóntico con remoción de instrumento', '1', 'Conductos', 81, 'diente', null),
    ('Retratamiento endodóntico con remoción de instrumento', '2', 'Conductos', 82, 'diente', null),
    ('Retratamiento endodóntico con remoción de instrumento', '3', 'Conductos', 83, 'diente', null),
    ('Retratamiento endodóntico con remoción de instrumento', '4', 'Conductos', 84, 'diente', null),
    ('Tracción ortodóncica', null, null, 85, 'unidad', null),
    ('Tratamiento endodóntico', '1', 'Conductos', 86, 'diente', null),
    ('Tratamiento endodóntico', '2', 'Conductos', 87, 'diente', null),
    ('Tratamiento endodóntico', '3', 'Conductos', 88, 'diente', null),
    ('Tratamiento endodóntico', '4', 'Conductos', 89, 'diente', null)
  ) as v(tipo, subtipo, eje, orden, unidad, enlace)
  left join public.tratamientos t
    on t.clinica_id = clinica and t.borrado_en is null and v.enlace is not null and t.nombre = v.enlace
  where not exists (
    select 1 from public.valores x
    where x.clinica_id = clinica and x.tipo = v.tipo and x.subtipo is not distinct from v.subtipo
  );
end
$$;

revoke execute on function public.cargar_valores_base(uuid) from public, anon, authenticated;
grant execute on function public.cargar_valores_base(uuid) to service_role;

do $$
declare c uuid;
begin
  for c in select id from public.clinicas where borrado_en is null loop
    perform public.cargar_valores_base(c);
  end loop;
end
$$;

-- Una clínica nueva recibe la misma lista, después del catálogo (ahí están los tratamientos a los que se enlaza).
create or replace function public.alta_crear_clinica(
  hash text, usuario uuid, p_nombre text, p_contacto text, p_direccion text, p_correo text, p_doctor_nombre text, p_codigo text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  alta uuid;
  nueva uuid;
begin
  update public.altas set usado_en = now(), reservado_hasta = null
  where token_hash = hash and usado_en is null and vence_en > now() and rechazos < 5 and reservado_hasta > now()
  returning id into alta;
  if alta is null then raise exception 'enlace_no_disponible'; end if;

  if exists (select 1 from public.miembros where user_id = usuario) then raise exception 'cuenta_en_uso'; end if;

  insert into public.clinicas (nombre, contacto, direccion, correo) values (p_nombre, p_contacto, p_direccion, p_correo) returning id into nueva;
  perform public.cargar_catalogo_base(nueva);
  perform public.cargar_valores_base(nueva);
  insert into public.miembros (user_id, clinica_id, rol, nombre, codigo_colegio) values (usuario, nueva, 'doctor', p_doctor_nombre, p_codigo);
  update public.altas set clinica_id = nueva where id = alta;
  return nueva;
end
$$;
