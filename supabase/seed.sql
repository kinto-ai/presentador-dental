-- Solo local. Nunca correr `supabase db reset --linked`.
-- Semilla SOLO para el Supabase local (supabase db reset). Nunca se sube al proyecto remoto.
-- Clave local de prueba (no sirve en ninguna otra parte): prueba-local-2026
insert into public.clinicas (id, nombre, contacto, correo, color, texto_impuestos)
values ('a0000000-0000-4000-8000-000000000001', 'Clínica Dental Demo', '', 'clinica@ejemplo.test', '#2AA9A6', null);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
values
  ('00000000-0000-0000-0000-000000000000', 'd0000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', 'doctor.prueba@ejemplo.test', crypt('prueba-local-2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'd0000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', 'asistente.prueba@ejemplo.test', crypt('prueba-local-2026', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, email, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now()
from auth.users where email in ('doctor.prueba@ejemplo.test', 'asistente.prueba@ejemplo.test');

insert into public.miembros (user_id, clinica_id, rol, nombre, codigo_colegio) values
  ('d0000000-0000-4000-8000-0000000000d1', 'a0000000-0000-4000-8000-000000000001', 'doctor', 'Doctor de prueba', null),
  ('d0000000-0000-4000-8000-0000000000a1', 'a0000000-0000-4000-8000-000000000001', 'asistente', 'Asistente de prueba', null);
