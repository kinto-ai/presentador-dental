import { useEffect, useState } from 'react'
import { botonPrincipal, botonSecundario, tarjeta } from '../../ui'
import { enlaceWhatsapp } from '../../lib/enviar'
import type { Respuesta as Toque } from '../../../supabase/functions/_shared/respuestas.ts'

type Respuesta =
  | { estado: 'ok'; pdfUrl: string; descargaUrl: string; clinica: string; numero: string | null; whatsappClinica: string | null; respuesta: Toque | null; aceptado: boolean }
  | { estado: 'no_disponible' }

const FORMA = /^[A-Za-z0-9_-]{43}$/
export const NO_DISPONIBLE = 'Este presupuesto ya no está disponible, comuníquese con la clínica.'

async function pedir(token: string): Promise<Respuesta> {
  if (!FORMA.test(token)) return { estado: 'no_disponible' } // ni sale a la red
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/presupuesto-publico?t=${encodeURIComponent(token)}`, { referrerPolicy: 'no-referrer', cache: 'no-store' })
  const j = await r.json().catch(() => null)
  if (!r.ok && j?.estado !== 'no_disponible') throw new Error('falló')
  if (j?.estado === 'ok' && typeof j.pdfUrl === 'string' && typeof j.descargaUrl === 'string') return { clinica: '', numero: null, whatsappClinica: null, respuesta: null, aceptado: false, ...j }
  if (j?.estado === 'no_disponible') return j
  throw new Error('respuesta inesperada')
}

/** Anota lo que tocó el paciente. Devuelve false si el enlace ya no está disponible; lanza si falló la red o el servidor. */
async function responder(token: string, respuesta: Toque): Promise<boolean> {
  // keepalive: si el botón abre WhatsApp en la misma pestaña, la petición no se corta.
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/presupuesto-publico`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t: token, respuesta }), referrerPolicy: 'no-referrer', cache: 'no-store', keepalive: true })
  const j = await r.json().catch(() => null)
  if (j?.estado === 'ok') return true
  if (j?.estado === 'no_disponible') return false
  throw new Error('falló')
}

const BOTONES: { respuesta: Toque; texto: string }[] = [{ respuesta: 'acepta', texto: 'Acepto el plan' }, { respuesta: 'dudas', texto: 'Tengo dudas' }, { respuesta: 'agendar', texto: 'Quiero agendar' }]
const YA_DIJO: Record<Toque, string> = { acepta: 'Usted indicó que acepta el plan.', dudas: 'Usted indicó que tiene dudas.', agendar: 'Usted indicó que quiere agendar.' }
const MENSAJE_WHATSAPP = (t: Toque, numero: string | null) => t === 'dudas' ? `Hola, tengo dudas sobre mi presupuesto${numero ? ` N.º ${numero}` : ''}` : `Hola, quiero agendar para empezar mi plan${numero ? `, presupuesto N.º ${numero}` : ''}`

/** La página que abre el paciente desde el enlace (/p/:token): sin sesión, sin menú, solo el PDF y "Descargar". */
export function PresupuestoPublico({ token }: { token: string }) {
  const [r, setR] = useState<Respuesta | null | 'error'>(null)
  const [intento, setIntento] = useState(0)
  const [tocado, setTocado] = useState<Toque | null>(null) // lo que acaba de tocar en esta visita
  const [enviando, setEnviando] = useState(false)
  const [falloRespuesta, setFalloRespuesta] = useState(false)

  useEffect(() => {
    // El enlace no debe indexarse ni viajar como referencia a otro sitio (lleva el código del paciente).
    const metas = [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']].map(([name, content]) => {
      const m = document.createElement('meta')
      m.name = name
      m.content = content
      document.head.appendChild(m)
      return m
    })
    document.title = 'Su presupuesto'
    document.body.classList.add('publica')
    return () => { metas.forEach((m) => m.remove()); document.body.classList.remove('publica') }
  }, [])

  useEffect(() => {
    let vigente = true
    setR(null)
    pedir(token).then((x) => vigente && setR(x)).catch(() => vigente && setR('error'))
    return () => { vigente = false }
  }, [token, intento])

  // La dirección del PDF dura 10 minutos: al descargar se pide una nueva, así que una página que quedó abierta mucho rato sigue funcionando.
  async function descargar() {
    try {
      const x = await pedir(token)
      if (x.estado === 'ok') window.location.assign(x.descargaUrl)
      else setR(x)
    } catch { setR('error') }
  }

  async function tocar(t: Toque) {
    if (r === null || r === 'error' || r.estado !== 'ok') return
    setFalloRespuesta(false)
    // WhatsApp se abre dentro del clic: después de esperar la red el navegador bloquearía la ventana.
    if (t !== 'acepta' && r.whatsappClinica) window.open(enlaceWhatsapp(r.whatsappClinica, MENSAJE_WHATSAPP(t, r.numero)), '_blank', 'noopener')
    setEnviando(true)
    try {
      if (await responder(token, t)) setTocado(t)
      else setR({ estado: 'no_disponible' })
    } catch { setFalloRespuesta(true) } finally { setEnviando(false) }
  }

  return (
    <main className="fundido mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-3xl font-semibold leading-tight">Su presupuesto</h1>
      {r === null ? (
        <p className="text-secundario">Cargando…</p>
      ) : r === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-4 rounded-[10px] bg-alerta-fondo px-4 py-3 text-alerta">
          <p>No pudimos cargar el presupuesto. Revise su internet e intente de nuevo.</p>
          <button className={botonSecundario} onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
        </div>
      ) : r.estado === 'no_disponible' ? (
        <p role="status" className={`${tarjeta} p-6`}>{NO_DISPONIBLE}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <button className={botonPrincipal} onClick={descargar}>Descargar</button>
            <a className={`${botonSecundario} lg:hidden`} href={r.pdfUrl} target="_blank" rel="noreferrer noopener" referrerPolicy="no-referrer">Ver el documento</a>
          </div>
          {r.aceptado ? (
            <p role="status" className={`${tarjeta} p-5`}>Su plan ya está aceptado.</p>
          ) : (
            <section aria-label="Su respuesta" className="flex flex-col gap-3">
              {tocado ? (
                <p role="status" className={`${tarjeta} p-5`}>
                  {tocado === 'acepta' ? `Gracias. Le avisamos a ${r.clinica || 'la clínica'}; en su próxima cita firma el plan.` : r.whatsappClinica ? 'Gracias. Le abrimos WhatsApp con la clínica.' : 'La clínica le va a contactar.'}
                </p>
              ) : r.respuesta && <p role="status" className="text-secundario">{YA_DIJO[r.respuesta]}</p>}
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                {BOTONES.map((b) => (
                  <button key={b.respuesta} type="button" disabled={enviando} onClick={() => tocar(b.respuesta)}
                    className={`${b.respuesta === 'acepta' ? botonPrincipal : botonSecundario} min-h-12 w-full sm:w-auto`}>{b.texto}</button>
                ))}
              </div>
              {falloRespuesta && <p role="alert" className="text-sm text-alerta">No pudimos anotar su respuesta. Revise su internet e intente de nuevo.</p>}
            </section>
          )}
          <div className={`${tarjeta} max-lg:hidden overflow-hidden`}>
            <iframe title="Presupuesto" src={r.pdfUrl} referrerPolicy="no-referrer" className="h-[calc(100dvh-220px)] min-h-[560px] w-full border-0" />
          </div>
        </>
      )}
    </main>
  )
}
