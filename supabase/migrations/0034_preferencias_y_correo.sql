-- Tanda 12: Preferencias de la clínica (nomenclatura dentaria y moneda) y la plantilla del correo al paciente.
-- Aditiva: todas las columnas son nuevas, con valor por defecto o nulas, así que la app publicada (1.3.0) sigue insertando y leyendo igual sin conocerlas.
-- Quién las cambia: solo el doctor, porque la política clinicas_editar (0020) ya exige es_doctor(id); la asistente las lee con clinicas_ver. No hace falta política nueva.
--
-- Nomenclatura y moneda son de PRESENTACIÓN de la clínica, no del plan: los dientes siguen guardados en FDI y los montos siguen siendo los mismos números (no se convierte nada).
-- Por eso NO cuentan como contenido de un plan aprobado y planes_guardia no se toca:
--  * un plan ENVIADO conserva su PDF guardado, tal como lo recibió el paciente;
--  * un plan aprobado y todavía no enviado arma su PDF desde la base al enviarse (así funciona hoy), y saldrá con la preferencia vigente ese día.

alter table public.clinicas
  -- Cómo se numeran los dientes en pantalla, PDF y correo. En la base el diente es siempre FDI.
  add column nomenclatura text not null default 'FDI' check (nomenclatura in ('FDI', 'Universal')),
  -- Código ISO 4217 en que se presentan los montos (colón costarricense por defecto). La app valida contra la lista del navegador; la base solo cuida la forma.
  add column moneda text not null default 'CRC' check (moneda ~ '^[A-Z]{3}$'),
  -- Plantilla del correo al paciente. Nulo = el texto de fábrica (el correo de siempre más el enlace del paciente). El asunto va en una sola línea: un salto de línea
  -- en un encabezado de correo permitiría colar otro encabezado. Los campos {{...}} desconocidos los quita la función al armar el correo; aquí solo se acota el largo.
  add column correo_asunto text check (correo_asunto is null or (btrim(correo_asunto) <> '' and length(correo_asunto) <= 200 and correo_asunto !~ '[\r\n]')),
  add column correo_cuerpo text check (correo_cuerpo is null or (btrim(correo_cuerpo) <> '' and length(correo_cuerpo) <= 4000));
