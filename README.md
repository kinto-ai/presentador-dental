# Presentador Dental

**Una aplicación web para que una clínica dental arme el plan de tratamiento de cada paciente, se lo presente con un documento claro y sepa quién respondió.**

Es gratis y de código abierto (licencia MIT): la puede usar en su clínica, adaptarla a su marca o venderla como servicio a otras clínicas.

![Tablero de la clínica](docs/capturas/1-tablero.png)

## Qué hace

| | |
|---|---|
| **Tablero** | Quién respondió al plan (acepta, quiere agendar, tiene dudas), qué falta aprobar y qué vence esta semana. |
| **Diagnóstico** | Odontograma de adultos y de dientes de leche, por cara del diente, con 60 hallazgos en nueve pestañas. Ortodoncia, perfil facial y articulación con figuras. |
| **Plan y precios** | El diagnóstico sugiere los tratamientos. Etapas, cantidades, descuentos, prima y cuotas, con el total al día. |
| **Documento del paciente** | Un PDF con el logo y el color de la clínica: su boca en tres imágenes, el plan, los precios, consentimientos, opciones de pago y fotos. |
| **Envío y respuesta** | El plan sale por correo con un enlace donde el paciente lo lee y responde. A la clínica le llega el aviso. |
| **Equipo** | La asistente arma los planes y el doctor los aprueba y fija los precios. Cada clínica ve solo lo suyo. |
| **Catálogo** | Hallazgos, tratamientos, tarifas mínimas del Colegio y un editor visual para los documentos. |

## Cómo se ve

| Diagnóstico | Ortodoncia, rostro y articulación |
|---|---|
| ![Odontograma](docs/capturas/2-diagnostico.png) | ![Figuras de ortodoncia](docs/capturas/3-ortodoncia.png) |
| **Plan y precios** | **Pacientes** |
| ![Plan de tratamiento](docs/capturas/4-plan.png) | ![Lista de pacientes](docs/capturas/6-pacientes.png) |

**El documento que recibe el paciente:**

![Páginas del PDF](docs/capturas/5-documento-pdf.png)

Todos los nombres y datos de las capturas son inventados.

## Con qué está hecha

- **Pantalla:** React 19, Vite y Tailwind 4.
- **Servidor:** Supabase (Postgres, Auth, Storage y Edge Functions). La seguridad vive en la base: 43 reglas de acceso por fila (RLS) que separan una clínica de otra y al doctor de la asistente.
- **PDF:** `@react-pdf/renderer`.
- **Correo:** Resend.
- **Publicación:** Cloudflare Workers.
- **Pruebas:** 1.126 pruebas automáticas, incluidas las de permisos contra una base real.

Está en español, con colones y el formato de Costa Rica. Cambiar la moneda o los textos es tarea de unos archivos.

## El diseño

La app trae el diseño con el que se construyó: azul cobalto, paneles de vidrio y la foto del diente de fondo. Se puede cambiar por completo. Los colores, los radios y la letra viven en el bloque `@theme` de `src/index.css`, y la foto en `public/fondo/`.

## Correrla en su computadora

Necesita Node 22 o más nuevo, Docker y la [CLI de Supabase](https://supabase.com/docs/guides/cli).

```bash
npm ci
supabase start          # levanta la base local con las migraciones y una clínica de ejemplo
cp .env.example .env    # complete VITE_SUPABASE_URL y VITE_SUPABASE_CLAVE_PUBLICA con lo que imprime `supabase start`
npm run dev             # http://localhost:5180
```

Entre con `doctor.prueba@ejemplo.test` o `asistente.prueba@ejemplo.test`. La clave de los dos es `prueba-local-2026` y sirve **solo** en la base local.

```bash
npm test                # todas las pruebas; las de la base necesitan `supabase start`
```

## Publicarla

1. Cree un proyecto en Supabase y suba la base: `supabase link` y `supabase db push`.
2. Suba las funciones (`supabase functions deploy`) y póngales los secretos `APP_URL`, `RESEND_API_KEY` y `CORREOS_SECRETO`.
3. En `supabase/functions/_shared/correo.ts`, ponga como remitente una dirección de un dominio suyo verificado en Resend.
4. Compile y publique: `npm run build && npx wrangler deploy`. Para un dominio propio, vea el comentario de `wrangler.jsonc`.
5. En el Worker, ponga `CORREOS_URL` (variable) y `CORREOS_SECRETO` (secreto) para el correo diario a las clínicas.

Nunca suba el archivo `.env` ni la clave `service_role` al repositorio.

## Antes de usarla con pacientes

Los consentimientos, las garantías y los demás textos de `contenido/` son **borradores de ejemplo**. Un odontólogo, y de preferencia un abogado, tiene que revisarlos y ajustarlos a su clínica y a la ley de su país.

## Licencia

[MIT](LICENSE): úsela, cámbiela y véndala libremente, siempre que conserve el aviso de la licencia.

---

Hecha por **Kinto** · [github.com/kinto-ai](https://github.com/kinto-ai)
