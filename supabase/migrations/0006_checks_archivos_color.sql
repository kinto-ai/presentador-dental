-- Rutas de archivos y color: una ruta de otra clínica en `logo_path` o `consentimiento_archivo` haría que "ver" firmara un archivo ajeno
-- desde la pantalla; el primer tramo debe ser la propia clínica (igual que pide la política de Storage). Color: #RRGGBB.
alter table public.clinicas
  add constraint clinicas_logo_en_su_carpeta check (logo_path is null or starts_with(logo_path, id::text || '/')),
  add constraint clinicas_color_hex check (color is null or color ~ '^#[0-9A-Fa-f]{6}$');

alter table public.pacientes
  add constraint pacientes_consentimiento_en_su_carpeta check (consentimiento_archivo is null or starts_with(consentimiento_archivo, clinica_id::text || '/'));
