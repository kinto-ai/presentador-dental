// Alta de una clínica nueva con el enlace de un solo uso (/alta/<código>), Bloque G.
//   GET  ?t=<código>  -> { estado: 'ok', nombre } (el enlace sirve; nombre sugerido de la clínica) o { estado: 'no_disponible' }.
//   POST { token, nombre, telefono, direccion, correo, doctorNombre, doctorCorreo, codigoColegio } -> crea la clínica y le manda la invitación al doctor.
// Se publica SIN verificación de JWT (verify_jwt = false en config.toml, como presupuesto-publico): la abre una clínica que todavía no tiene cuenta.
// La seguridad es el código (32 bytes al azar, solo su hash está en la base) y que todo lo que se crea pasa por public.alta_crear_clinica, que gasta el enlace
// y crea todo en una sola transacción. Un código inexistente, vencido, usado o bloqueado da EXACTAMENTE la misma respuesta.
//
// Orden (el más seguro, a propósito): 1) validar y RESERVAR el enlace (solo un envío a la vez avanza; los demás reciben lo mismo que un enlace que no sirve y no mandan correo), 2) mirar que el correo del doctor no tenga ya una cuenta en uso (si la tiene, no se crea
// ni se manda nada), 3) invitar al doctor (esto crea su cuenta de Auth y manda el correo; si falla, no hay clínica a medias y el enlace sigue sin gastar para reintentar),
// 4) una sola transacción en la base: gasta el enlace, crea la clínica con su catálogo y anexos y suma al doctor. Si el 3 o el 4 fallan se suelta la reserva; si el 4 falla además se borra la
// cuenta que acabamos de crear (no queda huérfana) y el enlace sigue sin gastar. Lo peor posible es un correo de invitación muerto, nunca una clínica sin doctor.
// Variable: APP_URL (la misma de invitar-miembro), a dónde llega el doctor al abrir la invitación.
// Tanda 13: con la clínica ya creada se le manda al doctor el correo de bienvenida (RESEND_API_KEY; RESEND_URL solo para las pruebas). Si ese correo falla el alta NO falla: se anota el error y se sigue.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { esCorreo, unaLinea } from '../_shared/correo.ts'
import { armarBienvenida } from '../_shared/correos-clinica.ts'

const CABECERAS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*', // la página de alta vive en otro dominio que Supabase
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
}
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: CABECERAS })
const fallo = (estado: number, mensaje: string) => responder({ mensaje }, estado)
const NO_DISPONIBLE = { estado: 'no_disponible' }
const FORMA = /^[A-Za-z0-9_-]{43}$/
const MAX_CUERPO = 8_000

const hashDe = async (token: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Texto de una línea: sin saltos ni caracteres de control, sin < ni > (nada de HTML), recortado y con largo máximo. null si no cumple. */
function texto(v: unknown, max: number, { obligatorio = false } = {}): string | null {
  if (v === undefined || v === null) v = ''
  if (typeof v !== 'string') return null
  const t = v.trim()
  if (/[\u0000-\u001f\u007f<>]/.test(t) || t.length > max) return null
  return obligatorio && !t ? null : t
}

/** El correo de bienvenida (día 0). Nunca lanza: un fallo aquí no puede deshacer ni hacer fallar un alta que ya se completó. */
// deno-lint-ignore no-explicit-any
async function bienvenida(admin: any, clinicaId: string, clinica: string, doctor: string, para: string, appUrl: string) {
  const llave = Deno.env.get('RESEND_API_KEY')
  if (!llave) return console.error('[alta-clinica] sin RESEND_API_KEY: no se mandó la bienvenida')
  try {
    const r = await fetch(Deno.env.get('RESEND_URL') ?? 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${llave}`, 'content-type': 'application/json' },
      body: JSON.stringify(armarBienvenida({ clinica: { nombre: clinica }, doctor, para, appUrl })),
      signal: AbortSignal.timeout(8_000),
    })
    if (!r.ok) return console.error('[alta-clinica] Resend respondió', r.status) // nunca el cuerpo: trae direcciones
    const ahora = new Date().toISOString()
    const { error } = await admin.from('correos_clinica').insert({ clinica_id: clinicaId, tipo: 'bienvenida', intentos: 1, ultimo_intento_en: ahora, enviado_en: ahora })
    if (error) console.error('[alta-clinica] no se anotó la bienvenida:', error.code)
  } catch (e) { console.error('[alta-clinica] la bienvenida falló:', (e as { name?: string })?.name) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CABECERAS })
  if (req.method !== 'GET' && req.method !== 'POST') return fallo(405, 'Método no permitido.')
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

    if (req.method === 'GET') {
      const t = new URL(req.url).searchParams.get('t') ?? ''
      if (!FORMA.test(t)) return responder(NO_DISPONIBLE) // ni toca la base
      const { data, error } = await admin.rpc('alta_mirar', { hash: await hashDe(t) })
      if (error) throw error
      return responder(typeof data === 'string' ? { estado: 'ok', nombre: data } : NO_DISPONIBLE)
    }

    const bruto = await req.text()
    if (bruto.length > MAX_CUERPO) return fallo(413, 'El formulario es demasiado grande.')
    let c: Record<string, unknown> = {}
    try { c = JSON.parse(bruto) ?? {} } catch { /* queda vacío y falla abajo */ }
    if (typeof c.token !== 'string' || !FORMA.test(c.token)) return responder(NO_DISPONIBLE, 410)

    const nombre = texto(c.nombre, 120, { obligatorio: true })
    const telefono = texto(c.telefono, 60)
    const direccion = texto(c.direccion, 250)
    const correoClinica = texto(c.correo, 254)
    const doctorNombre = texto(c.doctorNombre, 120, { obligatorio: true })
    const doctorCorreo = texto(c.doctorCorreo, 254, { obligatorio: true })?.toLowerCase() ?? null
    const codigo = texto(c.codigoColegio, 40)
    if (nombre === null) return fallo(400, 'Escriba el nombre de la clínica (hasta 120 letras, sin < ni >).')
    if (telefono === null) return fallo(400, 'Revise el teléfono: es demasiado largo o trae símbolos que no se aceptan.')
    if (direccion === null) return fallo(400, 'Revise la dirección: es demasiado larga o trae símbolos que no se aceptan.')
    if (correoClinica === null || (correoClinica && !esCorreo(correoClinica))) return fallo(400, 'Revise el correo de la clínica: parece incompleto.')
    if (doctorNombre === null) return fallo(400, 'Escriba el nombre del doctor (hasta 120 letras, sin < ni >).')
    if (doctorCorreo === null || !esCorreo(doctorCorreo)) return fallo(400, 'Revise el correo del doctor: parece incompleto.')
    if (codigo === null) return fallo(400, 'Revise el código del Colegio: es demasiado largo o trae símbolos que no se aceptan.')

    const appUrl = Deno.env.get('APP_URL')
    if (!appUrl) return fallo(503, 'Las invitaciones no están configuradas. Avísele al administrador.')

    // Se RESERVA el enlace antes de invitar (un solo UPDATE atómico en la base): de N envíos simultáneos con el mismo enlace solo uno pasa y manda correo; los demás reciben lo
    // mismo que un enlace que no sirve. Sin esto, un enlace filtrado agotaría el tope de correos de Auth (lo comparten todas las clínicas).
    const hash = await hashDe(c.token)
    const { data: reservado, error: errReservar } = await admin.rpc('alta_reservar', { hash })
    if (errReservar) throw errReservar
    if (reservado !== true) return responder(NO_DISPONIBLE, 410)

    let creada = false
    let clinicaNueva = ''
    try {
      // El correo del doctor: una cuenta en uso (con sesión alguna vez, o que ya pertenece a una clínica) NO se suma sin que su dueño lo acepte.
      // Una cuenta que nunca se abrió y no está en ninguna clínica (una invitación vieja) sí se reutiliza: el enlace del correo es su forma de aceptar.
      const { data: cuentas, error: errCuenta } = await admin.rpc('cuenta_por_correo', { correo: doctorCorreo })
      if (errCuenta) throw errCuenta
      const cuenta = (cuentas as { user_id: string; confirmado: boolean }[] | null)?.[0]
      if (cuenta) {
        const { data: enClinica, error: errClinica } = await admin.from('miembros').select('clinica_id').eq('user_id', cuenta.user_id).limit(1)
        if (errClinica) throw errClinica
        if (cuenta.confirmado || enClinica?.length) {
          const { error: errRechazar } = await admin.rpc('alta_rechazar', { hash })
          if (errRechazar) throw errRechazar // si no se puede anotar el intento, no se responde como si nada: el tope de intentos es lo que protege al correo
          // Mensaje parejo: no dice si el correo existe, solo que no sirve para esto.
          return fallo(409, 'Ese correo del doctor no se puede usar para dar de alta la clínica. Escriba otro, o avísele al administrador.')
        }
      }

      const invitado = await admin.auth.admin.inviteUserByEmail(doctorCorreo, { redirectTo: appUrl, data: { clinica: unaLinea(nombre, 120) } }) // el correo dice a qué clínica lo invitan
      const idUsuario = invitado.data.user?.id
      if (invitado.error || !idUsuario) {
        return invitado.error?.status === 429
          ? fallo(429, 'Se mandaron demasiadas invitaciones seguidas. Intente de nuevo en un rato.')
          : fallo(502, 'No se pudo enviar la invitación. Intente de nuevo en unos minutos; el enlace sigue sirviendo.')
      }

      const { data: idClinica, error: errCrear } = await admin.rpc('alta_crear_clinica', {
        hash, usuario: idUsuario, p_nombre: nombre, p_contacto: telefono || null, p_direccion: direccion || null,
        p_correo: correoClinica || null, p_doctor_nombre: doctorNombre, p_codigo: codigo || null,
      })
      if (errCrear) {
        // La cuenta que acabamos de crear no tiene nada más: no se deja huérfana. (Si la cuenta ya existía antes, o ya quedó en una clínica, la base no deja borrarla.)
        if (!cuenta) await admin.auth.admin.deleteUser(idUsuario).catch(() => null)
        if (errCrear.message === 'enlace_no_disponible') return responder(NO_DISPONIBLE, 410) // la reserva venció (más de 2 minutos) o el enlace ya se gastó
        if (errCrear.message === 'cuenta_en_uso') return fallo(409, 'Ese correo del doctor no se puede usar para dar de alta la clínica. Escriba otro, o avísele al administrador.')
        throw errCrear
      }
      creada = true
      clinicaNueva = String(idClinica ?? '')
    } finally {
      // Cualquier salida sin clínica creada suelta la reserva, para que la clínica pueda reintentar enseguida (si la función se cae, la reserva vence sola a los 2 minutos).
      if (!creada) await admin.rpc('alta_soltar', { hash }).then(() => null, () => null)
    }
    await bienvenida(admin, clinicaNueva, nombre, doctorNombre, doctorCorreo, appUrl)
    return responder({ ok: true })
  } catch (e) {
    console.error('[alta-clinica] error:', (e as { name?: string })?.name, (e as { code?: string })?.code) // nunca el mensaje: puede traer correos
    return fallo(500, 'No se pudo completar el alta. Intente de nuevo en unos minutos; el enlace sigue sirviendo.')
  }
})
