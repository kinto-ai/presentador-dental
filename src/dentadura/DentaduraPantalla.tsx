// La dentadura de pantalla: el MISMO dibujo propio que usa el PDF (odontograma.js), pintado como SVG dentro de React, con una pieza = un botón de verdad encima.
// Se elige tocando (varias a la vez, tocar de nuevo quita), por cuadrante entero o quitando todo. Sin `onCambiar` es solo para mirar.
// En una pantalla angosta (celular) se muestra media arcada a la vez, con las piezas de al menos 44 px de ancho: lo que sobra se desliza dentro del dibujo, con una pista visible.
import { createElement, Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { soloDenticion, piezasEn } from './mapa'
import { aElementos, construir } from './odontograma.js'
import { describirPieza } from './vista'
import { nombreDiente, nomenclaturaActiva } from '../lib/nomenclatura'
import type { Denticion, MapaCondiciones } from './odontograma.js'
import { CUADRANTES, alternarCuadrante, alternarPieza, cuadranteCompleto, deDenticion, piezasDeDenticion } from './seleccion'

export type PropsDentadura = {
  den: Denticion
  diagnostico?: MapaCondiciones
  plan?: MapaCondiciones
  /** Piezas con algo que no tiene dibujo: anillo gris punteado. */
  sinDibujo?: number[]
  seleccion?: number[]
  /** Lo diagnosticado en cada pieza, en palabras (lo lee el lector de pantalla): ver describirPieza. */
  detalleDx?: Record<number, string[]>
  /** Con esta función las piezas se pueden tocar; sin ella la dentadura es solo para mirar. Recibe la selección entera (las dos denticiones). */
  onCambiar?: (seleccion: number[]) => void
  /** Se agrega al nombre accesible de cada pieza ("Diente 16 de Corona"): en el plan hay una dentadura por línea. */
  contexto?: string
  /** Lo que dice la imagen para quien no la ve (solo en la de solo lectura). */
  etiqueta?: string
  /** Dibuja tenues las piezas que no llevan nada (dentición mixta: solo de referencia) y sin la muela del juicio vacía. */
  referencia?: boolean
}

/** Lo más angosto que puede quedar una pieza para tocarla con el dedo. */
const TOQUE_MIN = 44
/** Lo más que se agranda el dibujo completo: la dentición de leche, más chica, no se estira hasta ocupar toda la tarjeta. */
const MAX_ESCALA = 1.4
/** Desde este ancho (en pantalla) caben las 32 piezas juntas; con menos se muestra media arcada. */
const FRACCION_COMPLETA = 0.86

function useAncho<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [ancho, setAncho] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => setAncho(el.clientWidth)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  return [ref, ancho] as const
}

const cuadrantesDe = (den: Denticion) => CUADRANTES[den]

const chip = (activo: boolean) => `inline-flex h-11 items-center justify-center rounded-full border px-3.5 text-[0.85rem] ${activo ? 'border-accion bg-accion text-white' : 'border-linea bg-superficie'}`

export function DentaduraPantalla({ den, diagnostico = {}, plan = {}, sinDibujo = [], seleccion = [], detalleDx, onCambiar, contexto, etiqueta, referencia = false }: PropsDentadura) {
  const [caja, ancho] = useAncho<HTMLDivElement>()
  const [lado, setLado] = useState<'derecha' | 'izquierda'>('derecha')
  const [foco, setFoco] = useState<number | null>(null)
  const [alFinal, setAlFinal] = useState(false)
  const botones = useRef(new Map<number, HTMLButtonElement>())
  const uid = useId()
  const editable = !!onCambiar

  const dx = useMemo(() => soloDenticion(diagnostico, den), [diagnostico, den])
  const pl = useMemo(() => soloDenticion(plan, den), [plan, den])
  const sd = useMemo(() => piezasEn(sinDibujo, den), [sinDibujo, den])
  const elegidas = useMemo(() => deDenticion(seleccion, den), [seleccion, den])
  const enOtra = seleccion.length - elegidas.length // piezas elegidas en la otra dentición: no se ven en este dibujo
  const llevan = useMemo(() => new Set([...Object.keys(dx).map(Number), ...Object.keys(pl).map(Number), ...sd]), [dx, pl, sd])

  const nomenclatura = nomenclaturaActiva() // la de la clínica: el dibujo y el nombre accesible de cada pieza hablan igual
  const completa = useMemo(() => construir({ denticion: den, nomenclatura }), [den, nomenclatura])
  const medida = ancho === 0 || ancho >= completa.ancho * FRACCION_COMPLETA ? 'completa' : lado
  const arbol = useMemo(() => construir({
    denticion: den, nomenclatura, vista: medida, diagnostico: dx, plan: pl, sinDibujo: sd, seleccion: elegidas, sinCordales: referencia, numeros: true,
    atenuadas: referencia ? piezasDeDenticion(den).filter((f) => !llevan.has(f)) : [],
  }), [den, nomenclatura, medida, dx, pl, sd, elegidas, referencia, llevan])

  const minZona = Math.min(...arbol.zonas.map((z) => z.ancho))
  // Completa: ocupa todo el ancho. Media arcada: ocupa todo el ancho, pero nunca deja una pieza por debajo de lo que se toca con el dedo (lo que sobra se desliza).
  const escala = medida === 'completa' ? ancho / arbol.ancho : Math.max(ancho / arbol.ancho, TOQUE_MIN / minZona)
  const anchoPx = medida === 'completa' ? null : Math.round(arbol.ancho * escala)
  const desliza = anchoPx !== null && anchoPx > ancho + 1

  const elementos = useMemo(() => aElementos<ReactElement>(arbol, (t, p, h) => createElement(t, p, ...h)), [arbol])

  const piezas = arbol.zonas.map((z) => z.pieza)
  const mitad = piezas.length / 2
  const arriba = piezas.slice(0, mitad), abajo = piezas.slice(mitad)
  const tiene = foco !== null && piezas.includes(foco) ? foco : piezas[0]

  function cambiar(nueva: number[]) { onCambiar?.(nueva) }

  function teclear(e: KeyboardEvent<HTMLButtonElement>, pieza: number) {
    const fila = arriba.includes(pieza) ? arriba : abajo, otra = fila === arriba ? abajo : arriba, i = fila.indexOf(pieza)
    const destino = e.key === 'ArrowRight' ? fila[i + 1] : e.key === 'ArrowLeft' ? fila[i - 1] : e.key === 'Home' ? fila[0] : e.key === 'End' ? fila[fila.length - 1]
      : (e.key === 'ArrowDown' && fila === arriba) || (e.key === 'ArrowUp' && fila === abajo) ? otra[i] : undefined
    if (destino === undefined) return
    e.preventDefault()
    botones.current.get(destino)?.focus()
  }

  const cuadrantes = CUADRANTES[den].filter((c) => medida === 'completa' || c.lado === medida)

  return (
    <div ref={caja} className="w-full min-w-0">
      {(editable || medida !== 'completa') && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {medida !== 'completa' && (
            <div role="group" aria-label="Lado de la boca" className="flex gap-2">
              {(['derecha', 'izquierda'] as const).map((l) => (
                <button key={l} type="button" aria-pressed={lado === l} onClick={() => { setLado(l); setAlFinal(false) }} className={chip(lado === l)}>{l === 'derecha' ? 'Lado derecho' : 'Lado izquierdo'}</button>
              ))}
            </div>
          )}
          {editable && (
            <div role="group" aria-label="Elegir un cuadrante entero" className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
              {cuadrantes.map((c) => (
                <button key={c.n} type="button" aria-pressed={cuadranteCompleto(elegidas, den, c.n)} onClick={() => cambiar(alternarCuadrante(seleccion, den, c.n))} className={`${chip(cuadranteCompleto(elegidas, den, c.n))} w-full`}>
                  {c.texto}
                </button>
              ))}
            </div>
          )}
          {editable && seleccion.length > 0 && (
            // Quita TODAS las piezas elegidas, también las de la otra dentición que no se ven ahora: lo que menos sorprende de un botón que dice "quitar selección".
            <button type="button" onClick={() => { cambiar([]); requestAnimationFrame(() => botones.current.get(tiene)?.focus()) }} className="h-11 rounded-full px-3 text-sm text-secundario underline">
              Quitar selección{enOtra > 0 ? ` (incluye ${enOtra} ${den === 'permanente' ? 'de leche' : enOtra === 1 ? 'permanente' : 'permanentes'})` : ''}
            </button>
          )}
        </div>
      )}
      <div className="relative">
        <div className="overflow-x-auto overscroll-x-contain rounded-[12px]" onScroll={(e) => { const el = e.currentTarget; setAlFinal(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) }}>
          <div className="relative mx-auto" style={anchoPx === null ? { width: '100%', maxWidth: Math.round(arbol.ancho * MAX_ESCALA) } : { width: anchoPx }}>
            <svg viewBox={`0 0 ${arbol.ancho} ${arbol.alto}`} style={{ display: 'block', width: '100%', height: 'auto' }} {...(editable ? { 'aria-hidden': true } : { role: 'img', 'aria-label': etiqueta ?? 'Dentadura' })}>
              {elementos}
            </svg>
            {editable && cuadrantesDe(den).map((c) => (
              <div key={c.n} role="group" aria-label={`${c.texto}${contexto ? `, ${contexto}` : ''}`} className="pointer-events-none absolute inset-0">
                {arbol.zonas.filter((z) => Math.floor(z.pieza / 10) === c.n).map((z) => {
                  const elegida = elegidas.includes(z.pieza)
                  const descripcion = describirPieza(z.pieza, dx, pl, detalleDx, sd)
                  const idDesc = `${uid}-d${z.pieza}`
                  return (
                    <Fragment key={z.pieza}>
                      {/* aria-description no es estándar todavía: la descripción va en un texto oculto y el botón la enlaza con aria-describedby. */}
                      {descripcion && <span id={idDesc} hidden className="sr-only">{descripcion}</span>}
                      <button type="button" aria-pressed={elegida} aria-label={`Diente ${nombreDiente(z.pieza, nomenclatura)}${contexto ? ` de ${contexto}` : ''}`} aria-describedby={descripcion ? idDesc : undefined}
                        tabIndex={z.pieza === tiene ? 0 : -1} data-pieza={z.pieza}
                        ref={(el) => { if (el) botones.current.set(z.pieza, el); else botones.current.delete(z.pieza) }}
                        onFocus={() => setFoco(z.pieza)} onKeyDown={(e) => teclear(e, z.pieza)}
                        onClick={() => cambiar(alternarPieza(seleccion, z.pieza))}
                        className="pointer-events-auto absolute rounded-[10px] outline-none hover:bg-accion/10 focus-visible:bg-accion/10 focus-visible:outline-[3px] focus-visible:-outline-offset-2 focus-visible:outline-accion"
                        style={{ left: `${(z.x / arbol.ancho) * 100}%`, top: `${(z.y / arbol.alto) * 100}%`, width: `${(z.ancho / arbol.ancho) * 100}%`, height: `${(z.alto / arbol.alto) * 100}%` }} />
                    </Fragment>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        {desliza && !alFinal && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-10 rounded-r-[12px] bg-gradient-to-l from-white to-transparent" />}
      </div>
      {desliza && <p className="mt-2 text-sm text-secundario" role="note">{alFinal ? 'Ya vio todos los dientes de este lado.' : 'Deslice a los lados: hay más dientes de este lado.'}</p>}
    </div>
  )
}
