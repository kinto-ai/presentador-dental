# Presentador Dental

Aplicación web para que una clínica dental arme planes de tratamiento y se los presente al paciente:

- **Pacientes:** ficha, archivo y eliminación.
- **Diagnóstico:** odontograma (adultos y dientes de leche), ortodoncia, perfil facial y ATM con figuras.
- **Plan:** etapas, tratamientos del catálogo, descuentos, cuotas y totales.
- **Documento del paciente en PDF:** logo y color de la clínica, consentimientos, opciones de pago, garantías y fotos.
- **Envío por correo** con un enlace donde el paciente ve el plan y lo acepta o lo rechaza. Al doctor le llega un aviso.
- **Roles:** el doctor aprueba y fija los precios; la asistente arma los planes.
- **Catálogo** de hallazgos, tratamientos y tarifas, con un editor visual para los documentos.

Está en español (Costa Rica, colones). Los textos de `contenido/` son **borradores de ejemplo**: un odontólogo debe revisarlos antes de usarlos con pacientes.

## Con qué está hecha

React 19 + Vite + Tailwind 4 en el navegador, Supabase (base Postgres con RLS, Auth, Storage y Edge Functions) en el servidor, Resend para los correos y Cloudflare Workers para publicarla.

## Correrla en su computadora

Necesita Node 22 o más nuevo, Docker y la [CLI de Supabase](https://supabase.com/docs/guides/cli).

```bash
npm ci
supabase start          # levanta la base local y aplica las migraciones y la semilla
cp .env.example .env    # complete VITE_SUPABASE_URL y VITE_SUPABASE_CLAVE_PUBLICA con lo que imprime `supabase start`
npm run dev             # http://localhost:5180
```

La semilla (`supabase/seed.sql`) crea una clínica de ejemplo con dos usuarios: `doctor.prueba@ejemplo.test` y `asistente.prueba@ejemplo.test`. Los dos usan la clave `prueba-local-2026`, que sirve **solo** en la base local. Para cargar el catálogo de ejemplo, corra `supabase/catalogo.sql` en esa base.

## Pruebas

```bash
npm test
```

Las pruebas de `supabase/` necesitan la base local encendida (`supabase start`).

## Publicarla

1. Cree un proyecto en Supabase y aplique las migraciones: `supabase link` y después `supabase db push`.
2. Suba las funciones (`supabase functions deploy`) y póngales estos secretos: `APP_URL`, `RESEND_API_KEY` y `CORREOS_SECRETO` (`SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase).
3. En `supabase/functions/_shared/correo.ts`, cambie la dirección del remitente por una de un dominio suyo verificado en Resend.
4. Compile y publique en Cloudflare: `npm run build && npx wrangler deploy`. Si quiere un dominio propio, vea el comentario de `wrangler.jsonc`.
5. En el Worker, ponga `CORREOS_URL` (variable) y `CORREOS_SECRETO` (secreto) para el correo diario a las clínicas.

Nunca suba el archivo `.env` ni la clave `service_role` al repositorio.

## Diseño

El tema vive en `src/index.css`: colores, radios y tipografía en el bloque `@theme`. Cámbielo ahí para darle su propia cara.
