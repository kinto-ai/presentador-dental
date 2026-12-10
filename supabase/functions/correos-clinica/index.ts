// POST (sin cuerpo) -> manda el correo "cómo crear el primer plan" a las clínicas que hoy les toca y responde { ok, enviados, fallidos }. Lo llama una vez al día el cron del Worker
// de Cloudflare (worker/index.ts) con el secreto compartido en la cabecera x-correos-secreto. Se publica SIN verificación de JWT (verify_jwt = false en config.toml): la puerta es el secreto.
// Qué clínicas toca lo decide la base (public.correos_reclamar_primer_plan): creadas hace 24 a 72 horas, sin ningún plan, con la casilla de Preferencias prendida y sin correo previo;
// las marca en la misma sentencia, así que dos corridas a la vez no mandan dos correos. Si Resend falla se desmarca y se reintenta en una corrida posterior (hasta 3 intentos).
// Variables: CORREOS_SECRETO (el secreto compartido), RESEND_API_KEY, APP_URL (las mismas de las otras funciones); RESEND_URL existe solo para que las pruebas apunten a un Resend falso.
// Ni la respuesta ni los logs llevan correos, nombres ni ids: solo cantidades y códigos de estado.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { armarPrimerPlan } from '../_shared/correos-clinica.ts'
import { esCorreo } from '../_shared/correo.ts'

const TOPE = 50
const CABECERAS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: CABECERAS })

const sha = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
/** Compara en tiempo constante (con el hash de cada uno, para que ni el largo se note). */
async function mismoSecreto(a: string, b: string) {
  const [x, y] = await Promise.all([sha(a), sha(b)])
  let dif = 0
  for (let i = 0; i < x.length; i++) dif |= x[i] ^ y[i]
  return dif === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ mensaje: 'Método no permitido.' }, 405)
  const secreto = Deno.env.get('CORREOS_SECRETO')
  if (!secreto) return responder({ mensaje: 'Los correos no están configurados.' }, 503)
  const recibido = req.headers.get('x-correos-secreto')
  if (!recibido || !(await mismoSecreto(recibido, secreto))) return responder({ mensaje: 'No autorizado.' }, 401)

  const llave = Deno.env.get('RESEND_API_KEY')
  const appUrl = Deno.env.get('APP_URL')
  if (!llave || !appUrl) return responder({ mensaje: 'Los correos no están configurados.' }, 503) // antes de reclamar: reclamar gasta un intento
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data, error } = await admin.rpc('correos_reclamar_primer_plan', { limite: TOPE })
    if (error) throw error
    let enviados = 0, fallidos = 0
    for (const c of (data ?? []) as { clinica: string; clinica_nombre: string; doctor_nombre: string | null; doctor_correo: string }[]) {
      let bien = false
      try {
        if (esCorreo(c.doctor_correo)) {
          const r = await fetch(Deno.env.get('RESEND_URL') ?? 'https://api.resend.com/emails', {
            method: 'POST',
            headers: { authorization: `Bearer ${llave}`, 'content-type': 'application/json' },
            body: JSON.stringify(armarPrimerPlan({ clinica: { nombre: c.clinica_nombre }, doctor: c.doctor_nombre, para: c.doctor_correo, appUrl })),
            signal: AbortSignal.timeout(10_000),
          })
          bien = r.ok
          if (!r.ok) console.error('[correos-clinica] Resend respondió', r.status) // nunca el cuerpo: trae direcciones
        }
      } catch (e) { console.error('[correos-clinica] el envío falló:', (e as { name?: string })?.name) }
      if (bien) enviados++
      else {
        fallidos++
        // Desmarca para que la próxima corrida lo reintente (hasta 3 intentos). Si esto también falla, esa clínica queda sin correo: es mejor que mandarlo dos veces.
        const { error: desmarcar } = await admin.from('correos_clinica').update({ enviado_en: null }).eq('clinica_id', c.clinica).eq('tipo', 'primer_plan')
        if (desmarcar) console.error('[correos-clinica] no se pudo desmarcar:', desmarcar.code)
      }
    }
    return responder({ ok: true, enviados, fallidos })
  } catch (e) {
    console.error('[correos-clinica] error:', (e as { name?: string })?.name, (e as { code?: string })?.code)
    return responder({ mensaje: 'No se pudo completar la corrida.' }, 500)
  }
})
