-- Etapas e ítems del plan (Bloque 3). Misma receta de siempre: RLS por es_miembro(clinica_id), borrado_en, bitácora y borrado suave, y
-- claves foráneas con clinica_id para que una fila de una clínica nunca apunte a un plan, etapa o tratamiento de otra.
-- Cada ítem guarda su PROPIO precio, nombre y unidad (copiados del catálogo al agregarlo): cambiar el catálogo no mueve un presupuesto armado.

-- Un descuento va completo: tipo, valor y el nombre que se ve en el documento; el porcentaje no pasa de 100.
create function public.descuento_valido(nombre text, tipo text, valor int) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when tipo is null and valor is null then true
    when tipo is null or valor is null or nombre is null or btrim(nombre) = '' then false
    when tipo = 'porcentaje' then valor between 0 and 100
    else tipo = 'monto'
  end
$$;

alter table public.planes add constraint planes_descuento_completo check (public.descuento_valido(descuento_nombre, descuento_tipo, descuento_valor));

create table public.etapas (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  plan_id uuid not null,
  orden int not null,
  nombre text not null check (btrim(nombre) <> ''),
  descripcion text,
  descuento_nombre text,
  descuento_tipo text check (descuento_tipo in ('porcentaje', 'monto')),
  descuento_valor int check (descuento_valor >= 0),
  creado_en timestamptz not null default now(),
  borrado_en timestamptz,
  unique (id, clinica_id),
  foreign key (plan_id, clinica_id) references public.planes (id, clinica_id),
  constraint etapas_descuento_completo check (public.descuento_valido(descuento_nombre, descuento_tipo, descuento_valor))
);
create index on public.etapas (clinica_id, plan_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas (id),
  etapa_id uuid not null,
  tratamiento_id uuid not null,
  nombre text not null check (btrim(nombre) <> ''),
  unidad text not null check (unidad in ('unidad', 'diente', 'arcada', 'cuotas')),
  precio int not null check (precio between 0 and 999999999),
  cantidad int not null default 1 check (cantidad >= 1),
  dientes int[] not null default '{}' check (public.dientes_fdi_validos(dientes)),
  opcional boolean not null default false,
  prima int check (prima between 0 and 999999999),
  mensualidad int check (mensualidad between 0 and 999999999),
  meses int check (meses between 1 and 120),
  orden int not null default 0,
  creado_en timestamptz not null default now(),
  borrado_en timestamptz,
  foreign key (etapa_id, clinica_id) references public.etapas (id, clinica_id),
  foreign key (tratamiento_id, clinica_id) references public.tratamientos (id, clinica_id),
  -- Prima, mensualidad y meses van juntos y solo en los ítems de cuotas.
  constraint items_cuotas_completas check ((unidad = 'cuotas') = (prima is not null and mensualidad is not null and meses is not null) and (unidad = 'cuotas' or (prima is null and mensualidad is null and meses is null)))
);
create index on public.items (clinica_id, etapa_id);

do $$
declare t text;
begin
  foreach t in array array['etapas', 'items'] loop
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
