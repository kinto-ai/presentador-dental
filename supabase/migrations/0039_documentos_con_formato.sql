-- ORDEN DE PUBLICACIÓN: esta migración va ANTES que el frontend nuevo (el editor guarda documentos más largos que el tope viejo y la pantalla esconde el botón de archivar de fábrica contando con este candado).
-- 0039: Documentos con formato (editor visual, tanda 2). SOLO aditiva y compatible con la versión anterior de la app, que sigue corriendo contra esta base.
-- 1. El texto de un documento ahora puede ser el JSON del editor (nodos, marcas y atributos) en la misma columna donde iba el markdown: pesa más que el markdown de antes
--    (el consentimiento de fábrica pasa de 5 KB a 10 KB), así que el tope sube de 50.000 a 200.000 caracteres. El tope sigue existiendo: una base sin límite recibe lo que sea.
--    No hay migración de datos: los documentos que ya existen se quedan en markdown y la app los convierte al leerlos; recién al guardar desde el editor quedan en JSON.
-- 2. Un documento de fábrica no se puede eliminar (archivar es eliminar: ya no se ofrece en los planes). El botón desaparece en la pantalla y aquí se exige igual,
--    porque ocultar un botón no protege. Quien ya archivó uno antes lo puede reactivar. La clave de un documento tampoco se cambia con sesión (quitársela lo volvería «propio» y entonces sí se
--    podría archivar). Sin sesión (migraciones, mantenimiento) no se aplica; el DELETE directo no lo puede hacer `authenticated` (solo tiene select, insert y update), y el borrado suave
--    que dispara un DELETE de quien sí puede (administración, sin sesión de usuario) pasa por aquí con auth.uid() nulo.
alter table public.anexos drop constraint anexos_texto_check;
alter table public.anexos add constraint anexos_texto_check check (btrim(texto) <> '' and length(texto) <= 200000);

create function public.anexos_de_fabrica_no_se_eliminan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and old.clave is distinct from new.clave then
    raise exception 'La clave de un documento no se cambia.';
  end if;
  if auth.uid() is not null and old.clave is not null and old.borrado_en is null and new.borrado_en is not null then
    raise exception 'Un documento de fábrica no se puede eliminar.';
  end if;
  return new;
end
$$;
create trigger anexos_de_fabrica_no_se_eliminan before update on public.anexos for each row execute function public.anexos_de_fabrica_no_se_eliminan();
