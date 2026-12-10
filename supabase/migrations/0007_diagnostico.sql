-- Planes de tratamiento (en borrador desde el diagnóstico), diagnóstico por hallazgo y diente, y ortodoncia sin dientes.
-- Misma receta de siempre: RLS por es_miembro(clinica_id), borrado_en, bitácora y borrado suave. Las claves foráneas llevan clinica_id
-- para que una fila de una clínica nunca apunte a un paciente, plan u hallazgo de otra.

alter table public.pacientes add constraint pacientes_id_clinica_unico unique (id, clinica_id);

create table public.planes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  paciente_id uuid not null,
  nombre text not null default 'Plan de tratamiento' check (btrim(nombre) <> ''),
  estado text not null default 'borrador' check (estado in ('borrador', 'por_aprobar', 'aprobado', 'enviado', 'aceptado', 'rechazado', 'vencido')),
  version int not null default 1 check (version >= 1),
  plan_anterior_id uuid,
  vigencia_dias int not null default 30 check (vigencia_dias between 1 and 365),
  -- Lo siguiente lo llenan los bloques de aprobación y envío; aquí nace vacío.
  numero text,
  token text,
  aprobado_por uuid references auth.users (id),
  aprobado_en timestamptz,
  enviado_en timestamptz,
  aceptado_en timestamptz,
  aceptado_archivo text, -- ruta en el bucket clinica-archivos
  descuento_nombre text,
  descuento_tipo text check (descuento_tipo in ('porcentaje', 'monto')),
  descuento_valor int check (descuento_valor >= 0),
  creado_en timestamptz not null default now(),
  borrado_en timestamptz,
  unique (id, clinica_id),
  foreign key (paciente_id, clinica_id) references public.pacientes (id, clinica_id),
  foreign key (plan_anterior_id, clinica_id) references public.planes (id, clinica_id),
  constraint planes_archivo_en_su_carpeta check (aceptado_archivo is null or starts_with(aceptado_archivo, clinica_id::text || '/'))
);
create index on public.planes (clinica_id, paciente_id);

-- FDI: permanentes 11-18, 21-28, 31-38, 41-48; de leche 51-55, 61-65, 71-75, 81-85. Un hueco (null) en la lista tampoco vale.
create function public.dientes_fdi_validos(dientes int[]) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (
    select 1 from unnest(dientes) d
    where d is null or not (
      (d / 10 between 1 and 4 and d % 10 between 1 and 8) or (d / 10 between 5 and 8 and d % 10 between 1 and 5)
    )
  )
$$;

create table public.diagnosticos (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null,
  hallazgo_id uuid not null,
  dientes int[] not null default '{}' check (public.dientes_fdi_validos(dientes)),
  caras text[] not null default '{}' check (caras <@ array['oclusal', 'mesial', 'distal', 'vestibular', 'lingual']),
  observaciones text,
  creado_en timestamptz not null default now(), -- orden de la lista: editar una fila no la mueve
  borrado_en timestamptz,
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id),
  foreign key (hallazgo_id, clinica_id) references public.hallazgos (id, clinica_id)
);
create index on public.diagnosticos (clinica_id, plan_id);

-- Ortodoncia: una fila por plan, sin dientes. Los ids son los de la pantalla (src/lib/diagnostico.ts).
create table public.ortodoncia (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null unique,
  clase text check (clase in ('I', 'II', 'III')),
  problemas text[] not null default '{}' check (problemas <@ array['apinamiento', 'diastema', 'mordida_abierta', 'mordida_profunda', 'mordida_cruzada_anterior', 'mordida_cruzada_posterior', 'resalte', 'desvio_linea_media']),
  perfil text check (perfil in ('convexo', 'recto', 'concavo')),
  atm text[] not null default '{}' check (atm <@ array['bruxismo', 'chasquido', 'dolor', 'apertura_limitada']),
  observaciones text,
  borrado_en timestamptz,
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id)
);
create index on public.ortodoncia (clinica_id);

do $$
declare t text;
begin
  foreach t in array array['planes', 'diagnosticos', 'ortodoncia'] loop
    execute format('create trigger %I after insert or update on public.%I for each row execute function public.registrar_bitacora()', t || '_bitacora', t);
    execute format('create trigger %I before delete on public.%I for each row execute function public.borrar_suave()', t || '_borrar_suave', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.es_miembro(clinica_id))', t || '_ver', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.es_miembro(clinica_id))', t || '_sumar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.es_miembro(clinica_id)) with check (public.es_miembro(clinica_id))', t || '_editar', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end
$$;
