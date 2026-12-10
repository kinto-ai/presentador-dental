-- Con es_miembro exigiendo clínica no borrada, cualquier miembro podía poner borrado_en en su clínica y dejarla sin acceso a todos.
-- Borrar una clínica queda solo para administración (SQL o service_role: auth.uid() es nulo); los demás datos de la clínica se siguen editando.
create function public.rechazar_autoborrado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.borrado_en is distinct from old.borrado_en then
    raise exception 'Una clínica no se borra desde la aplicación; comuníquese con la administración';
  end if;
  return new;
end
$$;

create trigger clinicas_sin_autoborrado before update on public.clinicas
  for each row execute function public.rechazar_autoborrado();
