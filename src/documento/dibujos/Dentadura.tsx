// La dentadura numerada del documento: pinta con los elementos SVG de react-pdf el árbol que arma src/dentadura (el dibujo no sabe nada de PDF).
// Con piezas de leche y permanentes a la vez (dentición mixta) van una debajo de la otra, cada una con su título; sin cordales, y las piezas que no
// llevan hallazgo ni tratamiento se dibujan tenues: solo son de referencia, no dicen qué dientes tiene hoy el paciente.
import { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, Svg, Text, View } from '@react-pdf/renderer'
import { createElement, type ElementType, type ReactElement } from 'react'
import { piezasDe, piezasEn, soloDenticion } from '../../dentadura/mapa'
import { nomenclaturaActiva } from '../../lib/nomenclatura'
import * as realista from '../../dentadura/odontograma.js'
import type { Denticion, MapaCondiciones, NombreElemento } from '../../dentadura/odontograma.js'

const ELEMENTOS: Record<NombreElemento, ElementType> = { g: G, path: Path, rect: Rect, circle: Circle, ellipse: Ellipse, line: Line, polygon: Polygon, polyline: Polyline }
/** `sinDibujo`: piezas con algo que no tiene dibujo (anillo gris punteado). */
export type EstadoDibujo = { diagnostico?: MapaCondiciones; plan?: MapaCondiciones; sinDibujo?: number[] }

/** Alto de lo que se dibuja por cada punto de ancho: la dentición de leche es más alta que ancha. */
const PROPORCION = { permanente: 0.485, temporal: 0.726 }
/** El ancho con que el dibujo de una sola dentición mide `alto` de alto (con tope de 440, para que no se vea gigante en hojas con poco que dibujar). */
export const anchoParaAlto = (den: Denticion, alto: number) => Math.min(440, alto / PROPORCION[den])

function Una({ den, estado, ancho, detalle, referencia }: { den: Denticion; estado: EstadoDibujo; ancho: number; detalle: boolean; referencia: boolean }) {
  const diagnostico = soloDenticion(estado.diagnostico ?? {}, den), plan = soloDenticion(estado.plan ?? {}, den), sinDibujo = piezasEn(estado.sinDibujo ?? [], den)
  const llevan = new Set([...piezasDe(diagnostico), ...piezasDe(plan), ...sinDibujo])
  const a = realista.construir({
    denticion: den, nomenclatura: nomenclaturaActiva(), detalle, diagnostico, plan, sinDibujo, sinCordales: referencia,
    atenuadas: referencia ? realista.PIEZAS[den].map((p) => p.fdi).filter((f) => !llevan.has(f)) : [],
  })
  return (
    <Svg viewBox={`0 0 ${a.ancho} ${a.alto}`} width={ancho} height={(ancho * a.alto) / a.ancho}>
      {realista.aElementos<ReactElement>(a, (t, p, h) => createElement(ELEMENTOS[t], p, ...h))}
    </Svg>
  )
}

/** `ancho` es el del dibujo permanente. `mixta` pone las dos denticiones una debajo de la otra. */
export function Dentadura({ mixta = false, den = 'permanente', estado, ancho, detalle = false }: { mixta?: boolean; den?: Denticion; estado: EstadoDibujo; ancho: number; detalle?: boolean }) {
  if (!mixta) return <Una den={den} estado={estado} ancho={ancho} detalle={detalle} referencia={false} />
  const titulo = { fontSize: 8, fontWeight: 700, color: '#5F6670', marginBottom: 2 } as const
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={titulo}>Dientes de leche</Text>
      <Una den="temporal" estado={estado} ancho={ancho * 0.64} detalle={detalle} referencia />
      <Text style={{ ...titulo, marginTop: 8 }}>Dientes permanentes</Text>
      <Una den="permanente" estado={estado} ancho={ancho} detalle={detalle} referencia />
    </View>
  )
}
