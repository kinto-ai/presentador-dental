import { useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { Barra } from './barra'
import { Icono } from './iconos'
import { iniciales } from './lib/iniciales'
import type { Perfil } from './sesion'

/**
 * El nombre de la clínica abre el menú: preferencias, descripciones, usuarios (solo el doctor) y salir.
 * Se cierra con Escape, al tocar afuera, al cambiar de ruta, al elegir cualquier ítem (aunque sea la pantalla donde ya se está o la
 * navegación se cancele) y cuando el foco sale del menú con Tab.
 */
function MenuClinica({ perfil, ruta }: { perfil: Perfil; ruta: string[] }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const rutaTexto = ruta.join('/')
  const nombre = perfil.clinicaNombre || 'Clínica'
  useEffect(() => setAbierto(false), [rutaTexto])
  useEffect(() => {
    if (!abierto) return
    const afuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAbierto(false); boton.current?.focus() } }
    document.addEventListener('pointerdown', afuera)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('pointerdown', afuera); document.removeEventListener('keydown', tecla) }
  }, [abierto])
  const item = 'flex min-h-[46px] w-full items-center rounded-[18px] px-4 text-left font-medium hover:bg-white/15 active:bg-white/25 focus-visible:outline-white focus-visible:outline-offset-[-2px]'
  return (
    // El foco que sale a otro elemento cierra el menú. Si relatedTarget es null (un clic en vidrio vacío, Safari que no enfoca botones) no se cierra aquí: de eso se ocupa el clic de afuera.
    <div ref={caja} className="pointer-events-auto relative ml-auto min-w-0"
      onBlur={(e) => { if (e.relatedTarget && !caja.current?.contains(e.relatedTarget as Node)) setAbierto(false) }}>
      <button ref={boton} type="button" aria-expanded={abierto} aria-controls="menu-clinica" aria-label={`Menú de la clínica: ${nombre}`} onClick={() => setAbierto((a) => !a)}
        className="vidrio flex min-h-14 max-w-full items-center gap-2 rounded-full py-0 pl-2 pr-3 font-semibold min-[400px]:pr-4 transition-transform duration-100 active:scale-[0.97]">
        <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-[0.8rem] font-bold text-accion">{iniciales(nombre)}</span>
        <span className="min-w-0 max-w-[13rem] truncate max-[399px]:hidden">{nombre}</span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 transition-transform duration-200 ${abierto ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {abierto && (
        <ul id="menu-clinica" onClick={() => { setAbierto(false); boton.current?.focus() }}
          className="materializar vidrio-menu absolute right-0 top-[calc(100%+10px)] z-20 w-[272px] max-w-[calc(100vw-2rem)] rounded-menu bg-[rgba(5,16,72,0.8)] p-2.5">
          <li><a className={item} href="#/preferencias">Preferencias</a></li>
          <li><a className={item} href="#/descripciones">Editar descripciones</a></li>
          {perfil.rol === 'doctor' && <li><a className={item} href="#/usuarios">Usuarios</a></li>}
          <li aria-hidden="true" className="mx-3 my-1.5 h-px bg-white/20" />
          <li><button type="button" className={`${item} text-[#FFC9C2]`} onClick={() => supabase.auth.signOut()}>Salir</button></li>
        </ul>
      )}
    </div>
  )
}

/**
 * Renglón de arriba, que se desplaza con la página: la barra de secciones (barra.tsx; «Crear plan» a la izquierda, las secciones al centro) y a la derecha el menú de la clínica.
 * Más angosto que --breakpoint-barra las secciones pasan a un cajón lateral que abre el botón de menú, con una pantalla tenue detrás.
 */
export function Encabezado({ perfil, ruta }: { perfil: Perfil | null | 'error' | undefined; ruta: string[] }) {
  const [abierta, setAbierta] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const rutaTexto = ruta.join('/')
  useEffect(() => setAbierta(false), [rutaTexto])
  useEffect(() => {
    if (!abierta) return
    // Con el cajón abierto la pantalla de atrás queda inerte (sin foco ni toques); el foco empieza dentro del cajón y al cerrar vuelve al botón de menú.
    // Es <main>, no #contenido: el cajón vive dentro de #contenido y un inert ahí lo dejaría sin foco.
    const principal = document.querySelector<HTMLElement>('#contenido > main')
    if (principal) principal.inert = true
    document.getElementById('barra')?.querySelector('a')?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierta(false) }
    document.addEventListener('keydown', tecla)
    // Si la pantalla se agranda hasta la barra de arriba (una tableta que se gira), el cajón se cierra: si no, quedaría el velo y el foco volvería a un botón oculto.
    const ancha = window.matchMedia('(width >= 70rem)')
    const alAgrandar = () => { if (ancha.matches) setAbierta(false) }
    ancha.addEventListener('change', alAgrandar)
    return () => {
      document.removeEventListener('keydown', tecla)
      ancha.removeEventListener('change', alAgrandar)
      if (principal) principal.inert = false
      boton.current?.focus()
    }
  }, [abierta])
  return (
    <>
      {abierta && <div aria-hidden="true" onClick={() => setAbierta(false)} className="fundido fixed inset-0 z-20 bg-[rgba(0,12,60,0.5)] print:hidden" />}
      <header className="flex min-h-14 items-center gap-3 pt-5 print:hidden">
        <button ref={boton} type="button" aria-label="Menú de secciones" aria-expanded={abierta} aria-controls="barra" onClick={() => setAbierta((a) => !a)}
          className="abrir-barra vidrio size-14 shrink-0 items-center justify-center rounded-full transition-transform duration-100 active:scale-[0.97]">
          <span className="size-6"><Icono nombre="menu" /></span>
        </button>
        <Barra ruta={ruta} abierta={abierta} onElegir={() => setAbierta(false)} onCerrar={() => setAbierta(false)} />
        {/* Con el cajón abierto el menú de la clínica queda detrás del velo: inerte para que el Tab no se escape ahí. */}
        <div inert={abierta} className="flex min-w-0 flex-1 basis-0 justify-end">{perfil && perfil !== 'error' && <MenuClinica perfil={perfil} ruta={ruta} />}</div>
      </header>
    </>
  )
}
