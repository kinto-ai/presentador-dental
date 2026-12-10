// POST { clinicaId, correo, nombre, rol, codigoColegio? } -> invita por correo a una persona nueva de la clínica (menú de la clínica > Usuarios).
// Se publica CON verificación de JWT. Además valida ella misma, con la sesión de quien llama, que sea un doctor ACTIVO de esa clínica
// (es_doctor responde por la sesión, nunca por lo que mande el navegador): una asistente o alguien de otra clínica recibe 403.
// La llave de servicio se usa solo para invitar (auth.admin) y para saber si el correo ya tiene cuenta; la fila de `miembros` se crea
// con la sesión de quien invita, así la política de la base vuelve a exigir que sea doctor y la bitácora anota quién lo hizo.
// Variable: APP_URL (supabase secrets set APP_URL=https://...), a dónde llega la persona al abrir el enlace; tiene que estar en las URL de redirección permitidas de Auth.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { esCorreo, unaLinea } from '../_shared/correo.ts'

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CABECERAS })
  if (req.method !== 'POST') return fallo(405, 'Método no permitido.')
  const sesion = req.headers.get('authorization')
  if (!sesion) return fallo(401, 'Ingrese de nuevo para invitar.')
  try {
    const cuerpo = await req.json().catch(() => null)
    const { clinicaId, rol } = cuerpo ?? {}
    const correo = typeof cuerpo?.correo === 'string' ? cuerpo.correo.trim() : ''
    const nombre = typeof cuerpo?.nombre === 'string' ? cuerpo.nombre.trim() : ''
    const codigo = typeof cuerpo?.codigoColegio === 'string' ? cuerpo.codigoColegio.trim() : ''
    if (typeof clinicaId !== 'string' || !UUID.test(clinicaId)) return fallo(400, 'No encontramos la clínica.')
    if (!esCorreo(correo)) return fallo(400, 'Revise el correo: parece incompleto.')
    if (!nombre || nombre.length > 120) return fallo(400, 'Escriba el nombre (hasta 120 letras).')
    if (rol !== 'doctor' && rol !== 'asistente') return fallo(400, 'Elija si es doctor o asistente.')
    if (codigo.length > 40) return fallo(400, 'El código del Colegio es demasiado largo.')

    const url = Deno.env.get('SUPABASE_URL')!
    const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: sesion } }, auth: { persistSession: false } })
    const { data: esDoctor, error } = await usuario.rpc('es_doctor', { clinica: clinicaId })
    if (error?.code === '42501' || error?.code === 'PGRST301' || error?.code === 'PGRST303') return fallo(401, 'Ingrese de nuevo para invitar.') // sin sesión de verdad o vencida
    if (error) throw error
    if (esDoctor !== true) return fallo(403, 'Solo un doctor de la clínica puede invitar a otras personas.')

    const appUrl = Deno.env.get('APP_URL')
    if (!appUrl) return fallo(503, 'Las invitaciones no están configuradas.')
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
    // Para el correo: nombre de la clínica y de quien invita, leídos de la base con la sesión de quien llama (nunca de lo que mande el navegador).
    const { data: clinica } = await usuario.from('clinicas').select('nombre').eq('id', clinicaId).maybeSingle()
    const { data: { user: quien } } = await usuario.auth.getUser(sesion.replace(/^Bearer\s+/i, ''))
    const { data: yo } = quien ? await usuario.from('miembros').select('nombre').eq('clinica_id', clinicaId).eq('user_id', quien.id).maybeSingle() : { data: null }
    const datos = { clinica: unaLinea(clinica?.nombre ?? '', 120), invita: unaLinea(yo?.nombre ?? '', 120) }
    const invitar = async () => {
      const r = await admin.auth.admin.inviteUserByEmail(correo, { redirectTo: appUrl, data: datos })
      return { id: r.data.user?.id ?? null, estado: r.error ? (r.error.status === 429 ? 429 : 502) : 0 }
    }
    const falloInvitar = (estado: number) => estado === 429 ? fallo(429, 'Se mandaron demasiadas invitaciones seguidas. Intente de nuevo en un rato.') : fallo(502, 'No se pudo enviar la invitación. Intente de nuevo en unos minutos.')
    const fila = { clinica_id: clinicaId, rol, nombre, codigo_colegio: rol === 'doctor' && codigo ? codigo : null }

    const { data: cuentas, error: errCuenta } = await admin.rpc('cuenta_por_correo', { correo })
    if (errCuenta) throw errCuenta
    const cuenta = (cuentas as { user_id: string; confirmado: boolean }[] | null)?.[0]

    if (!cuenta) {
      const nueva = await invitar()
      if (nueva.estado || !nueva.id) return falloInvitar(nueva.estado)
      const { error: errFila } = await usuario.from('miembros').insert({ ...fila, user_id: nueva.id })
      if (errFila) {
        await admin.auth.admin.deleteUser(nueva.id) // la cuenta recién creada no tiene nada más: no se deja huérfana
        throw errFila
      }
      return responder({ ok: true })
    }

    // El correo ya tiene cuenta: no se reinvita a quien ya entró ni se le cambia nada a una persona de otra clínica.
    const { data: aqui, error: errAqui } = await usuario.from('miembros').select('borrado_en').eq('clinica_id', clinicaId).eq('user_id', cuenta.user_id).maybeSingle()
    if (errAqui) throw errAqui
    if (aqui) {
      if (aqui.borrado_en) return fallo(409, 'Ese correo ya estuvo en la clínica y está desactivado. Reactívelo desde la lista.')
      if (cuenta.confirmado) return fallo(409, 'Ese correo ya es parte de la clínica.')
      const otra = await invitar() // todavía no abrió el enlace: se le manda de nuevo
      return otra.estado ? falloInvitar(otra.estado) : responder({ ok: true, reenviada: true })
    }
    // Una cuenta en uso (o que estuvo en otra clínica, aunque esté desactivada) no se suma sin que su dueño lo acepte: se rechaza.
    const { data: enOtra, error: errOtra } = await admin.from('miembros').select('clinica_id').eq('user_id', cuenta.user_id).limit(1)
    if (errOtra) throw errOtra
    if (enOtra?.length || cuenta.confirmado) return fallo(409, 'Ese correo ya tiene una cuenta y no se puede sumar desde aquí. Escríbale al administrador para resolverlo.')
    // Cuenta sin usar y sin clínica (una invitación que nunca se abrió): se suma y se le manda el enlace, que es su forma de aceptar.
    const { error: errFila } = await usuario.from('miembros').insert({ ...fila, user_id: cuenta.user_id })
    if (errFila) throw errFila
    const otra = await invitar()
    if (otra.estado) return falloInvitar(otra.estado)
    return responder({ ok: true })
  } catch (e) {
    console.error('[invitar-miembro] error:', (e as { name?: string })?.name, (e as { code?: string })?.code) // nunca el mensaje: puede traer correos
    return fallo(500, 'No se pudo invitar. Intente de nuevo en unos minutos.')
  }
})
