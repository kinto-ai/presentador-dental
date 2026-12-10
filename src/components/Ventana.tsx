import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Ventana flotante reutilizable. `etiquetadoPor`: id de un título visible que ya está dentro (si no, se usa `titulo`, oculto). Escape y el clic afuera piden cerrar (`onCerrar`): quien la usa decide si pregunta antes.
 * Va en el <body> (así no la tapa el velo ni la barra) con z-29: sobre la barra lateral (25) y bajo los avisos (30), que deben verse encima.
 * Lo de atrás (#contenido) queda inerte, el fondo no se desplaza, el foco queda atrapado y vuelve a donde estaba al cerrar. En celular ocupa toda la pantalla; `pequena` (un aviso o una pregunta) queda como hoja pegada abajo y del alto de su contenido.
 */
export function Ventana({ titulo, onCerrar, children, ancho = 'sm:max-w-5xl', pequena = false, etiquetadoPor }: { titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string; pequena?: boolean; etiquetadoPor?: string }) {
  const id = useId()
  const caja = useRef<HTMLDivElement>(null)
  const empezoAfuera = useRef(false)
  const cerrar = useRef(onCerrar)
  cerrar.current = onCerrar

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const contenido = document.getElementById('contenido')
    const estabaInerte = contenido?.inert ?? false
    if (contenido) contenido.inert = true
    const desborde = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    caja.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (e.isComposing) return; e.preventDefault(); e.stopPropagation(); cerrar.current(); return }
      if (e.key !== 'Tab' || !caja.current) return
      const lista = [...caja.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((el) => !el.closest('[inert]') && !el.matches(':disabled') && el.offsetParent !== null)
      if (!lista.length) { e.preventDefault(); caja.current.focus(); return }
      const primero = lista[0], ultimo = lista[lista.length - 1], activo = document.activeElement
      if (e.shiftKey && (activo === primero || activo === caja.current)) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && activo === ultimo) { e.preventDefault(); primero.focus() }
      else if (!caja.current.contains(activo)) { e.preventDefault(); primero.focus() }
    }
    document.addEventListener('keydown', tecla, true)
    return () => {
      document.removeEventListener('keydown', tecla, true)
      if (contenido) contenido.inert = estabaInerte
      document.body.style.overflow = desborde
      if (antes && document.contains(antes)) antes.focus()
    }
  }, [])

  return createPortal(
    // Cuenta como "afuera" solo si el toque empieza Y termina en el velo (un arrastre que empieza adentro o termina adentro no cierra).
    <div className={`fundido fixed inset-0 z-[29] flex justify-center bg-[rgba(0,12,60,0.5)] sm:items-center sm:p-6 ${pequena ? 'items-end' : 'items-stretch'} print:hidden`}
      onPointerDown={(e) => { empezoAfuera.current = e.target === e.currentTarget }}
      onPointerUp={(e) => { const cierra = empezoAfuera.current && e.target === e.currentTarget; empezoAfuera.current = false; if (cierra) cerrar.current() }}>
      <div ref={caja} role="dialog" aria-modal="true" aria-labelledby={etiquetadoPor ?? `${id}t`} tabIndex={-1} style={{ transformOrigin: 'center' }}
        className={`materializar vidrio-menu relative flex w-full flex-col overflow-hidden outline-none ${pequena ? 'max-sm:rounded-b-none max-sm:rounded-t-menu sm:max-h-full' : 'max-sm:rounded-none sm:h-[min(46rem,100%)]'} sm:rounded-menu ${ancho}`}>
        {!etiquetadoPor && <h2 id={`${id}t`} className="sr-only">{titulo}</h2>}
        {children}
      </div>
    </div>,
    document.body,
  )
}
