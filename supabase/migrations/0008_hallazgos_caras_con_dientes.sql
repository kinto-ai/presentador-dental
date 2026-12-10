-- Las caras son de un diente: un hallazgo que usa caras tiene que usar dientes (si no, el diagnóstico guardaría caras sueltas).
alter table public.hallazgos add constraint hallazgos_caras_con_dientes check (not usa_caras or usa_dientes);
