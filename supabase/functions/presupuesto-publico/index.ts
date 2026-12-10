// El enlace público del presupuesto (/p/:token): GET ?t=<token> -> { estado: 'ok', pdfUrl, descargaUrl, clinica, numero, whatsappClinica, respuesta, aceptado } o { estado: 'no_disponible' }.
// POST { t, respuesta: 'acepta' | 'dudas' | 'agendar' } -> { estado: 'ok' }: anota lo que tocó el paciente y avisa por correo al doctor que aprobó el plan.
// Se publica SIN verificación de JWT (--no-verify-jwt): lo abre el paciente, que no tiene cuenta. La seguridad es el token (32 bytes al azar) y que
// esta función solo entrega la dirección firmada (10 minutos) del PDF ya enviado. Usa la llave de servicio, que se salta las políticas de la base,
// así que valida ella misma lo que la base validaría: estado, borrado y vigencia.
// Un token inexistente, vencido, de un plan borrado o sin enviar da EXACTAMENTE la misma respuesta, en GET y en POST (nada se puede averiguar probando enlaces).
// Variables para el aviso al doctor: RESEND_API_KEY y APP_URL (sin ellas la respuesta se anota igual y no sale correo). RESEND_URL existe solo para las pruebas.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { armarAvisoDoctor, enlacePlan } from '../_shared/aviso-doctor.ts'
import { esCorreo } from '../_shared/correo.ts'
import { RESPUESTAS, ultimaRespuesta, type Respuesta } from '../_shared/respuestas.ts'
import { rutaPdfValida } from '../_shared/rutas.ts'
import { estaVencido } from '../_shared/vigencia.ts'
import { primerWhatsapp } from '../_shared/whatsapp.ts'

const CABECERAS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*', // la página del paciente vive en otro dominio que Supabase
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
}
const NO_DISPONIBLE = '{"estado":"no_disponible"}'
const FORMA = /^[A-Za-z0-9_-]{43}$/
const SEGUNDOS = 600 // 10 minutos
const APERTURA_MIN = 30 // una apertura anotada cada 30 minutos como máximo
const TOQUE_MIN = 10 // el mismo botón tocado varias veces anota una vez cada 10 minutos
const AVISO_HORAS = 24 // y manda como máximo un correo al doctor por día y por tipo de respuesta

const responder = (cuerpo: string, estado = 200) => new Response(cuerpo, { status: estado, headers: CABECERAS })

type Plan = { id: string; clinica_id: string; estado: string; numero: string | null; enviado_en: string | null; vigencia_dias: number; pdf_path: string | null; aprobado_por: string | null; pacientes: { nombre: string; borrado_en: string | null } | null; clinicas: { nombre: string; contacto: string | null; correo: string | null } | null }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CABECERAS })
  if (req.method !== 'GET' && req.method !== 'POST') return responder(NO_DISPONIBLE, 405)
  const post = req.method === 'POST'
  let t: string, respuesta: Respuesta | null = null
  if (post) {
    const cuerpo = await req.json().catch(() => null)
    t = typeof cuerpo?.t === 'string' ? cuerpo.t : ''
    if (RESPUESTAS.includes(cuerpo?.respuesta)) respuesta = cuerpo.respuesta
    if (!respuesta) return responder(NO_DISPONIBLE, 400)
  } else t = new URL(req.url).searchParams.get('t') ?? ''
  if (!FORMA.test(t)) return responder(NO_DISPONIBLE) // ni toca la base
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const { data, error } = await admin.from('planes').select('id, clinica_id, estado, numero, enviado_en, vigencia_dias, pdf_path, aprobado_por, pacientes(nombre, borrado_en), clinicas(nombre, contacto, correo)').eq('token', t).is('borrado_en', null).maybeSingle()
    if (error) throw error
    const plan = data as Plan | null
    // Responder solo se puede con el plan enviado (uno aceptado por la clínica ya no tiene qué responder); abrirlo y descargarlo, también aceptado.
    const estados = post ? ['enviado'] : ['enviado', 'aceptado']
    if (!plan || !plan.pacientes || plan.pacientes.borrado_en || !estados.includes(plan.estado) || !plan.enviado_en || estaVencido(plan.enviado_en, plan.vigencia_dias)) return responder(NO_DISPONIBLE)
    // Solo se firma la ruta con la forma exacta de ESTE plan (la base ya lo exige; aquí se repite porque firmar se hace con la llave de servicio).
    if (!rutaPdfValida(plan.pdf_path, plan.clinica_id, plan.id)) return responder(NO_DISPONIBLE)

    if (post) {
      await anotarRespuesta(admin, plan, respuesta!)
      return responder('{"estado":"ok"}')
    }

    // Anotar la apertura es secundario: si falla, el paciente igual ve su presupuesto.
    const { error: abrir } = await admin.rpc('anotar_evento', { p_plan: plan.id, p_tipo: 'abierto', p_minutos: APERTURA_MIN })
    if (abrir) console.error('[presupuesto-publico] no se anotó la apertura:', abrir.code)
    const { data: eventos, error: leer } = await admin.from('plan_eventos').select('tipo, creado_en').eq('plan_id', plan.id).like('tipo', 'paciente\\_%')
    if (leer) throw leer
    const { data: corregidos } = await admin.from('plan_eventos').select('tipo, creado_en').eq('plan_id', plan.id).eq('tipo', 'estado_corregido')

    const almacen = admin.storage.from('clinica-archivos')
    const [ver, bajar] = await Promise.all([almacen.createSignedUrl(plan.pdf_path!, SEGUNDOS), almacen.createSignedUrl(plan.pdf_path!, SEGUNDOS, { download: 'Presupuesto.pdf' })])
    if (ver.error || bajar.error) throw ver.error ?? bajar.error
    return responder(JSON.stringify({
      estado: 'ok', pdfUrl: ver.data.signedUrl, descargaUrl: bajar.data.signedUrl,
      clinica: plan.clinicas?.nombre ?? '', numero: plan.numero, whatsappClinica: primerWhatsapp(plan.clinicas?.contacto),
      respuesta: ultimaRespuesta([...(eventos ?? []), ...(corregidos ?? [])]), aceptado: plan.estado === 'aceptado',
    }))
  } catch (e) {
    console.error('[presupuesto-publico] error:', (e as { name?: string; code?: string })?.name, (e as { code?: string })?.code) // nunca el mensaje: puede traer datos
    return responder('{"estado":"error"}', 500) // un fallo nuestro no se disfraza de "ya no está disponible"
  }
})

/** Anota lo que tocó el paciente (una marca cada 10 minutos) y, si ese tipo no se avisó en las últimas 24 horas, le manda el correo al doctor que aprobó. */
async function anotarRespuesta(admin: ReturnType<typeof createClient>, plan: Plan, respuesta: Respuesta) {
  const tipo = `paciente_${respuesta}`
  // Se mira ANTES de anotar: la marca nueva misma caería dentro de las 24 horas.
  const desde = new Date(Date.now() - AVISO_HORAS * 3_600_000).toISOString()
  const { count, error: previo } = await admin.from('plan_eventos').select('id', { count: 'exact', head: true }).eq('plan_id', plan.id).eq('tipo', tipo).gt('creado_en', desde)
  if (previo) throw previo
  const { data: anotado, error } = await admin.rpc('anotar_evento', { p_plan: plan.id, p_tipo: tipo, p_minutos: TOQUE_MIN })
  if (error) throw error
  if (!anotado || count) return
  try { await avisarAlDoctor(admin, plan, respuesta) } catch (e) {
    // La respuesta ya quedó anotada: un correo que falla no se le cuenta al paciente.
    console.error('[presupuesto-publico] el aviso al doctor falló:', (e as { name?: string })?.name, (e as { code?: string })?.code)
  }
}

async function avisarAlDoctor(admin: ReturnType<typeof createClient>, plan: Plan, respuesta: Respuesta) {
  const llave = Deno.env.get('RESEND_API_KEY')
  const app = Deno.env.get('APP_URL')
  if (!llave || !app) return
  // Un doctor desactivado (o que ya no es doctor de esta clínica) no recibe más datos de pacientes: el aviso va al correo de la clínica.
  let activo = false
  if (plan.aprobado_por) {
    const { data, error } = await admin.from('miembros').select('user_id').eq('clinica_id', plan.clinica_id).eq('user_id', plan.aprobado_por).eq('rol', 'doctor').is('borrado_en', null).maybeSingle()
    if (error) throw error
    activo = !!data
  }
  const doctor = activo ? (await admin.auth.admin.getUserById(plan.aprobado_por!)).data.user?.email ?? null : plan.clinicas?.correo?.trim() || null
  if (!doctor || !esCorreo(doctor)) return
  const r = await fetch(Deno.env.get('RESEND_URL') ?? 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${llave}`, 'content-type': 'application/json' },
    body: JSON.stringify(armarAvisoDoctor({ clinica: { nombre: plan.clinicas?.nombre ?? '' }, para: doctor, paciente: plan.pacientes!.nombre, numero: plan.numero, respuesta, enlace: enlacePlan(app, plan.id) })),
  })
  if (!r.ok) console.error('[presupuesto-publico] Resend respondió', r.status) // nunca el cuerpo: trae direcciones
}
