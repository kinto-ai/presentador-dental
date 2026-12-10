// POST { planId } -> manda por Resend el PDF ya enviado del presupuesto al paciente (o a su encargado), con copia al doctor que lo aprobó.
// Lo único que acepta del navegador además del plan es una nota personal opcional (hasta 500 letras, texto plano, se escapa y no admite campos). El asunto y el mensaje los arma ESTA función con la plantilla de la clínica (clinicas.correo_asunto / correo_cuerpo, o el texto de fábrica) y los datos del plan, y SIEMPRE llevan el enlace
// del paciente (APP_URL/p/<token>). Nunca se confía en un texto que mande el navegador: si una versión vieja de la app manda `asunto` o `mensaje`, se ignoran.
// Se publica CON verificación de JWT. Además valida ella misma, con la sesión de quien llama (las políticas de la base hacen el filtro por clínica):
// el plan tiene que ser de su clínica, estar enviado y vigente. A quién se manda lo decide ESTA función desde la ficha del paciente: nunca una dirección
// que mande el navegador. La llave de servicio solo se usa para leer el correo del doctor (auth.users) y anotar cuándo salió el correo.
// Secretos: RESEND_API_KEY y APP_URL (la dirección pública de la clínica, la misma de invitar-miembro; supabase secrets set). RESEND_URL existe solo para que las pruebas apunten a un Resend falso.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { armarCorreo, esCorreo } from '../_shared/correo.ts'
import { armarCorreoDelPaciente, valoresDelCorreo } from '../_shared/correo-plantilla.ts'
import { calcularPlan, calcularPlanEnCuotas, etapaParaCalculo, itemParaCalculo, descuentoDe, rotuloTotal, totalVisible, type EtapaFila, type ItemFila } from '../_shared/plan-totales.ts'
import { MONEDA_POR_DEFECTO, esMoneda } from '../_shared/moneda.ts'
import { estaVencido, validoHasta } from '../_shared/vigencia.ts'

const CABECERAS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
  'cache-control': 'no-store',
}
const responder = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: CABECERAS })
const fallo = (estado: number, mensaje: string) => responder({ mensaje }, estado)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const limpio = (v: string | null | undefined) => v?.trim() || null

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CABECERAS })
  if (req.method !== 'POST') return fallo(405, 'Método no permitido.')
  const sesion = req.headers.get('authorization')
  if (!sesion) return fallo(401, 'Ingrese de nuevo para enviar el correo.')
  try {
    const cuerpo = await req.json().catch(() => null)
    const { planId, nota } = cuerpo ?? {} // `nota`: texto personal opcional del envío; se limpia y recorta en armarCorreoDelPaciente
    if (typeof planId !== 'string' || !UUID.test(planId)) return fallo(400, 'No encontramos el presupuesto.')

    const url = Deno.env.get('SUPABASE_URL')!
    const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: sesion } }, auth: { persistSession: false } })
    const { data: plan, error } = await usuario.from('planes')
      .select('id, clinica_id, estado, nombre, numero, token, enviado_en, vigencia_dias, pdf_path, aprobado_por, texto_total, reporte, descuento_nombre, descuento_tipo, descuento_valor, pacientes(nombre, correo, encargado_nombre, encargado_correo, borrado_en)')
      .eq('id', planId).is('borrado_en', null).maybeSingle()
    if (error?.code === '42501' || error?.code === 'PGRST301' || error?.code === 'PGRST303') return fallo(401, 'Ingrese de nuevo para enviar el correo.') // sin sesión de verdad (clave pública) o vencida
    if (error) throw error
    if (!plan) return fallo(404, 'No encontramos este presupuesto.') // también cuando es de otra clínica: no se revela que existe
    if (plan.estado !== 'enviado' || !plan.pdf_path || !plan.enviado_en) return fallo(409, 'Primero hay que enviar el presupuesto.')
    if (estaVencido(plan.enviado_en, plan.vigencia_dias)) return fallo(409, 'Este presupuesto ya venció.')

    // Igual que destinatario() de src/lib/pacientes.ts: el encargado, si el paciente tiene uno.
    const p = plan.pacientes as { nombre: string; correo: string | null; encargado_nombre: string | null; encargado_correo: string | null; borrado_en: string | null } | null
    if (!p || p.borrado_en) return fallo(404, 'No encontramos al paciente de este presupuesto.')
    const para = limpio(p.encargado_nombre) ? limpio(p.encargado_correo) : limpio(p.correo)
    if (!para || !esCorreo(para)) return fallo(422, limpio(p.encargado_nombre) ? 'El encargado de este paciente no tiene correo.' : 'Este paciente no tiene correo.')

    const llave = Deno.env.get('RESEND_API_KEY')
    const appUrl = Deno.env.get('APP_URL')
    if (!llave || !appUrl || !plan.token) return fallo(503, 'El correo no está configurado.') // sin la dirección pública no hay enlace que poner, y el enlace siempre va

    const [pdf, clinica, etapas, items, miembro] = await Promise.all([
      usuario.storage.from('clinica-archivos').download(plan.pdf_path),
      usuario.from('clinicas').select('nombre, correo, contacto, moneda, correo_asunto, correo_cuerpo').eq('id', plan.clinica_id).single(),
      usuario.from('etapas').select('id, orden, nombre, descuento_nombre, descuento_tipo, descuento_valor').eq('plan_id', plan.id).is('borrado_en', null),
      usuario.from('items').select('id, etapa_id, nombre, unidad, precio, cantidad, opcional, prima, mensualidad, meses, orden, descuento_nombre, descuento_tipo, descuento_valor, etapas!inner(plan_id)').eq('etapas.plan_id', plan.id).is('borrado_en', null),
      plan.aprobado_por ? usuario.from('miembros').select('nombre').eq('user_id', plan.aprobado_por).eq('clinica_id', plan.clinica_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ])
    if (pdf.error || clinica.error || etapas.error || items.error) throw pdf.error ?? clinica.error ?? etapas.error ?? items.error

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    const doctor = plan.aprobado_por ? (await admin.auth.admin.getUserById(plan.aprobado_por)).data.user?.email ?? null : null

    // El resumen sale de las mismas cuentas que el PDF (plan-totales.ts, con su prueba contra totales.ts). Con los precios apagados el correo no dice ningún monto.
    const filasEtapa = etapas.data as unknown as EtapaFila[]
    const orden = new Map(filasEtapa.map((e) => [e.id, e.orden]))
    const filasItem = [...(items.data as unknown as (ItemFila & { orden: number; nombre: string })[])].sort((a, b) => ((orden.get(a.etapa_id) ?? 0) - (orden.get(b.etapa_id) ?? 0)) || (a.orden - b.orden))
    const [etapasCalc, itemsCalc, descPlan] = [filasEtapa.map(etapaParaCalculo), filasItem.map(itemParaCalculo), descuentoDe(plan as unknown as { descuento_nombre: string | null; descuento_tipo: 'porcentaje' | 'monto' | null; descuento_valor: number | null })]
    const neto = calcularPlan(etapasCalc, itemsCalc, descPlan).neto
    const cuotas = calcularPlanEnCuotas(etapasCalc, itemsCalc, descPlan).neto
    const enCuotas = itemsCalc.some((i) => i.unidad === 'cuotas' && i.cuotas) && (cuotas.min !== neto.min || cuotas.max !== neto.max)
    const moneda = esMoneda(clinica.data.moneda) ? clinica.data.moneda : MONEDA_POR_DEFECTO
    const armado = armarCorreoDelPaciente({
      asuntoPlantilla: clinica.data.correo_asunto, cuerpoPlantilla: clinica.data.correo_cuerpo, conPrecios: totalVisible(plan.reporte), nota,
      valores: valoresDelCorreo({
        destinatario: limpio(p.encargado_nombre) ?? p.nombre, paciente: p.nombre,
        clinica: { nombre: clinica.data.nombre, telefonos: clinica.data.contacto, correo: clinica.data.correo },
        doctor: (miembro.data as { nombre: string | null } | null)?.nombre ?? null, plan: plan.nombre, numero: plan.numero,
        rotuloTotal: rotuloTotal(plan.texto_total, enCuotas), neto, enCuotas: enCuotas ? cuotas : null, mostrarTotal: totalVisible(plan.reporte),
        incluye: filasItem.filter((i) => !i.opcional).map((i) => i.nombre), validoHasta: validoHasta(plan.enviado_en, plan.vigencia_dias), moneda,
        enlace: `${appUrl.replace(/\/+$/, '')}/p/${plan.token}`,
      }),
    })

    const envio = await fetch(Deno.env.get('RESEND_URL') ?? 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${llave}`, 'content-type': 'application/json' },
      body: JSON.stringify(armarCorreo({
        clinica: clinica.data, para, cc: doctor && esCorreo(doctor) && doctor !== para ? [doctor] : [], asunto: armado.asunto, mensaje: armado.texto, html: armado.html, numero: plan.numero,
        pdf: new Uint8Array(await pdf.data.arrayBuffer()),
      })),
    })
    if (!envio.ok) {
      console.error('[enviar-presupuesto] Resend respondió', envio.status) // nunca el cuerpo: trae direcciones
      return fallo(502, 'No se pudo enviar el correo. Intente de nuevo en unos minutos.')
    }
    // El correo ya salió: si anotarlo falla, no se le dice a la persona que falló (reenviaría un duplicado).
    const { error: anotar } = await admin.from('planes').update({ correo_enviado_en: new Date().toISOString() }).eq('id', plan.id)
    if (anotar) console.error('[enviar-presupuesto] no se anotó la hora del correo:', anotar.code)
    // El historial del plan (quién lo envió y cuándo); tampoco aquí un fallo cambia lo que ve la persona.
    const { data: quien } = await usuario.auth.getUser(sesion.replace(/^Bearer\s+/i, ''))
    const { error: historial } = await admin.from('plan_eventos').insert({ clinica_id: plan.clinica_id, plan_id: plan.id, tipo: 'envio_correo', usuario_id: quien.user?.id ?? null })
    if (historial) console.error('[enviar-presupuesto] no se anotó el envío en el historial:', historial.code)
    return responder({ ok: true })
  } catch (e) {
    console.error('[enviar-presupuesto] error:', (e as { name?: string })?.name, (e as { code?: string })?.code) // nunca el mensaje: puede traer datos
    return fallo(500, 'No se pudo enviar el correo. Intente de nuevo en unos minutos.')
  }
})
