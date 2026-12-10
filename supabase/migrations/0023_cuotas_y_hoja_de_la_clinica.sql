-- Bloque F (v1.2.0): valores por defecto de las cuotas de ortodoncia y tamaño de hoja del PDF, por clínica.
-- Por qué en `clinicas`: cada clínica tiene su forma de cobrar (prima y meses) y su papel (carta o A4). Quién los cambia: solo el doctor, porque la política
-- clinicas_editar (0020) ya exige es_doctor(id); no hace falta política nueva.
alter table public.clinicas
  add column prima_cuotas_pct int not null default 20 check (prima_cuotas_pct between 0 and 100),
  add column meses_cuotas int not null default 24 check (meses_cuotas between 1 and 60),
  add column hoja text not null default 'carta' check (hoja in ('carta', 'a4'));
