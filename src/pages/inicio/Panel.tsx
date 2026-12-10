import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { formatearFecha } from '../../lib/montos'
import { armarPanel, desdeEnviados, diaDeVencimiento, type FilaEnviada } from '../../lib/panel'
import { boton, botonPrincipal, tarjeta } from '../../ui'
import { ListaPorAprobar } from '../plan/Aprobar'

/**
 * Lo pendiente al entrar (maqueta A-Tablero): sobre la foto, el saludo, el cartel con los pacientes que respondieron (cifra gigante, su frase y un botón de vidrio
 * que baja a esa lista) y una franja de vidrio de una línea con los tres números y "Crear plan de tratamiento"; debajo, la hoja con las listas y los accesos al pie.
 * El texto es blanco sobre la foto (clase sobre-foto); el diente de la foto queda libre a la derecha en pantallas anchas.
 */
const icono = (d: string, tam = 18, estilo = 'flex-none') => <svg aria-hidden="true" width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={estilo}><path d={d} /></svg>
const mas = icono('M12 5v14M5 12h14', 20)
const abajo = icono('M12 5v14M6 13l6 6 6-6')
const derecha = icono('M9 6l6 6-6 6', 16, 'flex-none text-terciario opacity-70')

export function Panel({ saludo, accesos }: { saludo: ReactNode; accesos: ReactNode }) {
  const [datos, setDatos] = useState<{ porAprobar: { id: string }[]; enviados: FilaEnviada[]; respuestas: { plan_id: string; tipo: string }[] } | null | 'error'>(null)
  useEffect(() => {
    // Dos consultas: lo que espera al doctor no compite con los enviados, y de los enviados solo los recientes, el más nuevo primero.
    Promise.all([
      supabase.from('planes').select('id').eq('estado', 'por_aprobar').is('borrado_en', null).limit(1000),
      supabase.from('planes').select('id, nombre, estado, enviado_en, vigencia_dias, pacientes(nombre)').eq('estado', 'enviado').gte('enviado_en', desdeEnviados(Date.now())).is('borrado_en', null).order('enviado_en', { ascending: false }).limit(1000),
      // Extra: si falla, el panel sale igual y esos planes quedan en "sin respuesta". shortcut: trae las 1000 respuestas más nuevas; con más, pedir solo las de los enviados vigentes.
      supabase.from('plan_ultima_respuesta').select('plan_id, tipo').order('creado_en', { ascending: false }).limit(1000),
    ]).then(([a, e, r]) => setDatos(a.error || e.error ? 'error' : { porAprobar: a.data, enviados: e.data as unknown as FilaEnviada[], respuestas: r.data ?? [] }))
  }, [])

  const cifras = (n: number[] | null) => (
    // Franja de vidrio medio de una línea (se parte en renglones solo cuando no cabe): tres conteos y, al final, el botón principal.
    <div role="group" aria-label="Pendientes" className="vidrio-panel flex flex-wrap items-center gap-x-0 gap-y-3 rounded-[28px] py-3.5 pl-2 pr-3.5">
      {['Por aprobar', 'Enviados sin respuesta', 'Vencen esta semana'].map((texto, i) => (
        <div key={texto} className="flex items-center gap-3 px-4 sm:px-5 xl:px-6 md:not-first:border-l md:not-first:border-white/15">
          <strong className="num text-[32px] font-semibold leading-10 tracking-[-0.02em]">{n ? n[i] : '–'}</strong>
          <span className="text-secundario">{texto}</span>
          {n && n[i] > 0 && i !== 1 && <span aria-hidden="true" className="punto" />}
        </div>
      ))}
      <span aria-hidden="true" className="hidden min-w-6 flex-1 xl:block" />
      <a href="#/planes/nuevo" className={`${botonPrincipal} ml-auto h-[52px] gap-2 whitespace-nowrap pl-[18px] pr-6 text-base max-sm:w-full`}>{mas}Crear plan de tratamiento</a>
    </div>
  )
  // Cartel: la cifra gigante sin tarjeta. El botón baja a la lista sin tocar el # de la dirección (es la ruta de la app): desplaza y le pasa el foco.
  const verLista = () => {
    const lista = document.getElementById('respondieron')
    lista?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    lista?.focus({ preventScroll: true })
  }
  const cartel = (n: number | null) => {
    const [a, b] = n === null ? ['Cargando lo pendiente…'] : n === 0 ? ['Ningún paciente ha respondido todavía.'] : n === 1 ? ['paciente respondió.', 'Llámelo hoy.'] : ['pacientes respondieron.', 'Llámelos hoy.']
    return (
      <div className="flex flex-wrap items-end gap-x-8 gap-y-5">
        <span className="num -ml-2.5 text-[clamp(7rem,14vw,11rem)] font-semibold leading-[0.78] tracking-[-0.04em]" aria-hidden={n === null}>{n ?? '–'}</span>
        <div className="flex flex-col items-start gap-5">
          <p className="m-0 text-[clamp(1.375rem,2.4vw,1.75rem)] font-semibold leading-[1.22] tracking-[-0.015em]">{a}{b && <>{" "}<br /><span className="text-white/70">{b}</span></>}</p>
          {n ? <button type="button" onClick={verLista} className={`${boton} boton-vidrio gap-2 pl-5 pr-4`}>Ver quiénes son{abajo}</button> : null}
        </div>
      </div>
    )
  }
  // Arriba, sobre la foto: saludo, cartel y franja. Abajo, la hoja con las listas y los accesos (que siempre están, también mientras carga).
  const portada = (n: number | null, c: number[] | null) => (
    <div className="sobre-foto flex flex-col gap-11 pt-8 sm:pt-[60px] lg:max-w-none">
      {saludo}
      <div className="flex flex-col gap-[52px]">{cartel(n)}{cifras(c)}</div>
    </div>
  )
  const hoja = (listas: ReactNode) => <div className="hoja mt-4 flex flex-col gap-7 sm:gap-8">{listas}{accesos}</div>

  if (datos === 'error') return <>{portada(null, null)}<p role="alert" className="mt-4 rounded-[16px] bg-alerta-fondo px-4 py-3 text-sm text-alerta">No pudimos cargar lo pendiente. Revise su internet e intente de nuevo.</p>{hoja(null)}</>
  if (!datos) return <>{portada(null, null)}{hoja(null)}</>

  const { porAprobar, respondieron, sinRespuesta, porVencer } = armarPanel(datos, Date.now())

  // Lo que pide acción va en un bloque blanco plano; lo que solo espera, directo sobre la hoja con líneas finas.
  const lista = (titulo: string, items: FilaEnviada[], pie: (f: FilaEnviada) => ReactNode, calma = false, id?: string) => items.length > 0 && (
    // tabIndex -1: el botón del cartel le pasa el foco a la lista de «El paciente respondió»; no es una parada del Tab.
    <section id={id} tabIndex={id ? -1 : undefined} className={`${calma ? '' : `${tarjeta} overflow-hidden`} focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-accion`} aria-label={titulo}>
      <div className={`flex items-baseline justify-between gap-4 ${calma ? 'px-5 pb-3 pt-1.5' : 'px-5 pb-3.5 pt-[18px]'}`}>
        <h2 style={{ letterSpacing: '-0.006em' }} className={`font-semibold ${calma ? 'text-[15px] leading-[22px] text-secundario' : 'text-[17px] leading-[22px]'}`}>{titulo}</h2>
        <span className="num text-sm text-terciario">{items.length}</span>
      </div>
      <ul>
        {items.map((f) => (
          <li key={f.id} className="border-t border-linea">
            <a href={`#/planes/${f.id}/documento`} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] py-2.5 pl-5 pr-3 hover:bg-texto/[0.04] focus-visible:outline-offset-[-2px]">
              <span className="min-w-0 flex-[1_1_180px]"><span className="block truncate font-semibold">{f.pacientes?.nombre ?? 'Paciente'}</span><span className="block truncate text-[13px] leading-[18px] text-terciario">{f.nombre}</span></span>
              <span className="ml-auto inline-flex items-center gap-4"><span className="inline-flex items-center gap-2 text-sm text-secundario"><span aria-hidden="true" className={`punto${calma ? ' calma' : ''}`} />{pie(f)}</span>{derecha}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )

  return (
    <>
      {portada(respondieron.length, [porAprobar, sinRespuesta.length, porVencer.length])}
      {hoja(<>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {lista('El paciente respondió', respondieron, (f) => respondieron.find((x) => x.id === f.id)?.respuesta, false, 'respondieron')}
          <ListaPorAprobar />
        </div>
        <div className="grid items-start gap-6 xl:grid-cols-2">
          {lista('Vencen esta semana', porVencer, (f) => `vence el ${formatearFecha(diaDeVencimiento(f))}`, true)}
          {lista('Enviados sin respuesta', sinRespuesta.filter((f) => !porVencer.includes(f)), (f) => `enviado el ${formatearFecha(new Date(f.enviado_en!))}`, true)}
        </div>
      </>)}
    </>
  )
}
