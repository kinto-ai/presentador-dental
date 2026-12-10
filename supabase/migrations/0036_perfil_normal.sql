-- 0036: el perfil facial "Recto" desaparece; lo normal es no marcar nada (perfil vacío), como en el sistema de referencia. La parte inferior de la cara ya era así (corta, alargada o vacío).
-- Los planes que decían "recto" pasan a vacío: "Normal" nunca sale en "Encontrado", ni en el documento, ni enciende la rueda.

-- Sin los disparadores propios de la tabla: tocar estas filas no debe devolver un plan aprobado a borrador, ni chocar con la guardia de un plan ya enviado
-- (mismo patrón de 0029). Se apagan y se prenden por su nombre dentro de esta misma transacción; si algo falla, se deshace todo y quedan prendidos.
alter table public.ortodoncia disable trigger ortodoncia_vuelve_a_borrador;
alter table public.ortodoncia disable trigger ortodoncia_plan_cerrado;
alter table public.ortodoncia disable trigger ortodoncia_bitacora; -- sin esto el registro quedaría sin usuario (la migración corre sin sesión)
update public.ortodoncia set perfil = null where perfil = 'recto';
alter table public.ortodoncia enable trigger ortodoncia_vuelve_a_borrador;
alter table public.ortodoncia enable trigger ortodoncia_plan_cerrado;
alter table public.ortodoncia enable trigger ortodoncia_bitacora;

alter table public.ortodoncia drop constraint ortodoncia_perfil_check;
alter table public.ortodoncia add constraint ortodoncia_perfil_check check (perfil in ('convexo', 'concavo'));
