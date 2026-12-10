// Arrastrar una etapa entera con el puntero (ratón, lápiz o dedo). Pointer Events propios: el arrastre nativo de HTML no existe en pantallas táctiles.
// La etapa sigue al puntero 1:1 (se mueve su transform directamente, sin pasar por React: re-pintar el plan 60 veces por segundo se notaría);
// solo el lugar donde caería (`destino`) es estado, porque cambia pocas veces y pinta la marca azul. Escape o cancelar el toque la deja donde estaba.
import { useCallback, useEffect, useRef, useState, type PointerEvent as PuntoReact } from 'react'
import { indiceDestino, moverEtapa } from '../../lib/etapasOrden'

const BORDE_PX = 72 // cerca del borde de la pantalla la página se desplaza sola, para poder llevar una etapa lejos
const VELOCIDAD_PX = 14

export function useArrastreEtapas({ ids, alSoltar, bloqueado }: { ids: string[]; alSoltar: (nuevos: string[], id: string) => void; bloqueado: boolean }) {
  const [arrastrando, setArrastrando] = useState<string | null>(null)
  const [destino, setDestino] = useState<number | null>(null) // lugar entre las OTRAS etapas (0 = antes de la primera de las otras)
  const limpiar = useRef<(() => void) | null>(null)
  const vivo = useRef({ ids, alSoltar })
  vivo.current = { ids, alSoltar }

  useEffect(() => () => limpiar.current?.(), [])

  const iniciar = useCallback((e: PuntoReact, id: string) => {
    if (bloqueado || limpiar.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    const tarjeta = document.querySelector<HTMLElement>(`[data-etapa="${id}"]`)
    if (!tarjeta) return
    e.preventDefault()
    const asa = e.currentTarget as HTMLElement
    try { asa.setPointerCapture(e.pointerId) } catch { /* el puntero ya no existe: el arrastre empieza igual y termina con el primer evento */ }
    const inicioY = e.clientY
    const inicioScroll = window.scrollY
    let y = e.clientY
    let actual: number | null = null
    let cuadro = 0
    const centrosDeLasOtras = () => [...document.querySelectorAll<HTMLElement>('[data-etapa]')].filter((x) => x !== tarjeta).map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2 })
    const poner = () => {
      tarjeta.style.transform = `translateY(${y - inicioY + (window.scrollY - inicioScroll)}px)`
      const d = indiceDestino(centrosDeLasOtras(), y)
      if (d !== actual) { actual = d; setDestino(d) }
    }
    const desplazar = () => {
      const h = window.innerHeight
      if (y < BORDE_PX) window.scrollBy(0, -VELOCIDAD_PX)
      else if (y > h - BORDE_PX) window.scrollBy(0, VELOCIDAD_PX)
      else { cuadro = requestAnimationFrame(desplazar); return }
      poner()
      cuadro = requestAnimationFrame(desplazar)
    }
    const mover = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; y = ev.clientY; poner() }
    const terminar = (soltar: boolean) => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', alSoltarPuntero)
      window.removeEventListener('pointercancel', alCancelar)
      window.removeEventListener('keydown', alTeclear)
      window.removeEventListener('blur', alPerderVentana)
      asa.removeEventListener('lostpointercapture', alPerderCaptura)
      tarjeta.style.transform = ''
      try { asa.releasePointerCapture(e.pointerId) } catch { /* ya soltado */ }
      limpiar.current = null
      setArrastrando(null)
      setDestino(null)
      if (soltar && actual !== null) {
        const { ids: lista, alSoltar: avisar } = vivo.current
        const nuevos = moverEtapa(lista, id, actual)
        if (nuevos.some((x, i) => x !== lista[i])) avisar(nuevos, id)
      }
    }
    const alSoltarPuntero = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) terminar(true) }
    const alCancelar = (ev: PointerEvent) => { if (ev.pointerId === e.pointerId) terminar(false) }
    // Cambiar de ventana a mitad o perder el puntero: el arrastre se cancela (la etapa vuelve a su lugar) en vez de quedar abierto.
    const alPerderVentana = () => terminar(false)
    const alPerderCaptura = () => terminar(false)
    const alTeclear = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); terminar(false) } }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', alSoltarPuntero)
    window.addEventListener('pointercancel', alCancelar)
    window.addEventListener('keydown', alTeclear)
    window.addEventListener('blur', alPerderVentana)
    asa.addEventListener('lostpointercapture', alPerderCaptura)
    limpiar.current = () => terminar(false)
    setArrastrando(id)
    poner()
    cuadro = requestAnimationFrame(desplazar)
  }, [bloqueado])

  return { arrastrando, destino, iniciar }
}
