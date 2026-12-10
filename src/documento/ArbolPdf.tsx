// El documento con formato dibujado en el PDF: recorre el árbol (documento/arbol.ts) con una lista cerrada de nodos y marcas; lo que no esté en la lista no se dibuja.
// Los textos de antes (markdown) llegan aquí ya convertidos, con los mismos estilos que tenía su dibujo: título, párrafo, aviso, viñetas y números salen igual que siempre.
// Reglas de la hoja: las viñetas, las filas de tabla, las citas cortas, las imágenes y los avisos no se parten entre páginas; la letra no trae negrita con cursiva (sale negrita).
import { Image, StyleSheet, Text, View } from '@react-pdf/renderer'
import type { ReactNode } from 'react'
import { TAMANOS, esColorHex, textoPlano, type Nodo } from './arbol.ts'
import { tamanoImagen } from './imagenes.ts'
import type { ImagenDocumento } from './tipos.ts'

const ANCHO = 516 // el ancho del contenido en las dos hojas (igual que en Presupuesto.tsx)
const BASE = 9.5 // el tamaño de la letra del documento
const LINEA = '#E3E6E9'
const MAX_ALTO_IMAGEN = 520 // una imagen más alta no entra en una página con su margen
const SANGRIA = 24

// Mismos valores que e.h1, e.h2 y e.parrafo de Presupuesto.tsx: el texto de antes sale con las medidas de siempre.
const s = StyleSheet.create({
  h1: { fontSize: 20, fontWeight: 700, letterSpacing: -0.3, lineHeight: 1.2, marginTop: 3 },
  h2: { fontSize: 12, fontWeight: 700, marginBottom: 3 },
  h3: { fontSize: 10.5, fontWeight: 700, marginBottom: 3 },
  parrafo: { marginTop: 3 },
})

type Marcas = { negrita: boolean; cursiva: boolean; subrayado: boolean; tachado: boolean; color?: string; resaltado?: string; tamano?: number }
function marcasDe(n: Nodo, enNegrita: boolean): Marcas {
  const tiene = (t: string) => (n.marks ?? []).some((m) => m.type === t)
  const ts = (n.marks ?? []).find((m) => m.type === 'textStyle')?.attrs as { color?: string; tamano?: string } | undefined
  const hl = (n.marks ?? []).find((m) => m.type === 'highlight')?.attrs as { color?: string } | undefined
  return {
    negrita: enNegrita || tiene('bold'), cursiva: tiene('italic'), subrayado: tiene('underline'), tachado: tiene('strike'),
    color: esColorHex(ts?.color) ? ts.color : undefined, resaltado: esColorHex(hl?.color) ? hl.color : undefined,
    tamano: ts?.tamano && Object.hasOwn(TAMANOS, ts.tamano) ? TAMANOS[ts.tamano as keyof typeof TAMANOS] : undefined,
  }
}

function Trozo({ n, enNegrita, color }: { n: Nodo; enNegrita: boolean; color?: string }) {
  const m = marcasDe(n, enNegrita)
  const decoracion = [m.subrayado ? 'underline' : '', m.tachado ? 'line-through' : ''].filter(Boolean).join(' ')
  // Sin negrita con cursiva: la letra no la trae y pedirla rompería el PDF. Con la cursiva sola, el colón ₡ (que la cursiva no trae) se dibuja con la letra normal.
  const cursiva = m.cursiva && !m.negrita
  const estilo = {
    ...(m.negrita ? { fontWeight: 700 } : {}), ...(cursiva ? { fontStyle: 'italic' as const } : {}), ...(decoracion ? { textDecoration: decoracion as 'underline' } : {}),
    ...((m.color ?? color) ? { color: m.color ?? color } : {}), ...(m.resaltado ? { backgroundColor: m.resaltado } : {}), ...(m.tamano ? { fontSize: BASE * m.tamano } : {}),
  }
  const texto = n.text ?? ''
  return <Text style={estilo}>{cursiva ? texto.split(/(₡)/).map((x, k) => (x === '₡' ? <Text key={k} style={{ fontStyle: 'normal' }}>{x}</Text> : x)) : texto}</Text>
}

function EnLinea({ nodos, enNegrita = false, color }: { nodos: Nodo[]; enNegrita?: boolean; color?: string }) {
  return <>{nodos.map((n, i) => (n.type === 'hardBreak' ? <Text key={i}>{'\n'}</Text> : n.type === 'text' ? <Trozo key={i} n={n} enNegrita={enNegrita} color={color} /> : null))}</>
}

const alinear = (n: Nodo) => { const a = n.attrs?.textAlign; return a === 'center' || a === 'right' || a === 'justify' ? { textAlign: a } as const : {} }
const sangrado = (n: Nodo) => (typeof n.attrs?.sangria === 'number' ? { marginLeft: SANGRIA * n.attrs.sangria } : {})

/** Un bloque corto no se parte entre páginas; uno largo sí: si no cabe en una hoja, react-pdf lo recorta y lo que sobra NO se imprime (un consentimiento incompleto). Misma idea que `partida` en Presupuesto.tsx. */
const LARGO = 500
const corto = (n: Nodo) => textoPlano([n]).length < LARGO

type Contexto = { color: string; imagenes?: Record<string, ImagenDocumento>; ancho: number }

function Bloque({ n, cx, primero = false }: { n: Nodo; cx: Contexto; primero?: boolean }): ReactNode {
  const hijos = n.content ?? []
  switch (n.type) {
    case 'heading': {
      const nivel = n.attrs?.level === 1 ? 1 : n.attrs?.level === 3 ? 3 : 2
      const estilo = [nivel === 1 ? s.h1 : nivel === 2 ? s.h2 : s.h3, { marginTop: nivel === 1 ? 14 : nivel === 2 ? 10 : 8 }, nivel === 1 ? { color: cx.color, marginBottom: 6 } : {}, alinear(n), sangrado(n)]
      return <Text minPresenceAhead={nivel === 1 ? undefined : 50} style={estilo}><EnLinea nodos={hijos} enNegrita color={nivel === 1 ? cx.color : undefined} /></Text>
    }
    case 'paragraph':
      if (hijos.length === 0) return <View style={{ height: BASE * 1.5, marginTop: 3 }} /> // una línea en blanco que puso quien escribió
      return <Text style={[primero ? { marginTop: 0 } : s.parrafo, alinear(n), sangrado(n)]}><EnLinea nodos={hijos} /></Text>
    case 'aviso':
      return <View wrap={!corto(n)} style={{ marginVertical: 6, padding: 6, borderRadius: 4, backgroundColor: '#FFF6E0' }}><Text style={{ fontSize: 8.5, color: '#7A4B00' }}><EnLinea nodos={hijos} /></Text></View>
    case 'bulletList': case 'orderedList': {
      const numerada = n.type === 'orderedList'
      const inicio = typeof n.attrs?.start === 'number' ? n.attrs.start : 1
      const ancho = numerada ? 18 : 12
      return (
        <>
          {hijos.map((item, i) => {
            const marca = numerada ? `${inicio + i}.` : '•'
            const bloques = item.content ?? []
            // Una viñeta larga pasa de hoja: con la marca en su propia columna react-pdf repartía las columnas por su cuenta; aquí la marca va al comienzo del texto.
            if (!corto(item)) {
              const [primero, ...resto] = bloques
              return (
                <View key={i} style={{ marginTop: 2 }}>
                  {primero?.type === 'paragraph'
                    ? <Text><Text>{marca + ' '}</Text><EnLinea nodos={primero.content ?? []} /></Text>
                    : <><Text>{marca}</Text>{primero && <Bloque n={primero} cx={cx} primero />}</>}
                  {resto.map((h, k) => <Bloque key={k} n={h} cx={cx} />)}
                </View>
              )
            }
            return (
              <View key={i} wrap={false} style={{ flexDirection: 'row', marginTop: 2 }}>
                <Text style={{ width: ancho }}>{marca}</Text>
                <View style={{ flex: 1 }}>{bloques.map((h, k) => <Bloque key={k} n={h} cx={{ ...cx, ancho: cx.ancho - ancho }} primero={k === 0} />)}</View>
              </View>
            )
          })}
        </>
      )
    }
    case 'blockquote':
      return (
        <View wrap={!corto(n)} style={{ marginVertical: 6, paddingVertical: 5, paddingLeft: 10, paddingRight: 6, borderLeftWidth: 3, borderLeftColor: cx.color, backgroundColor: '#F4F6F8' }}>
          {hijos.map((h, k) => <Bloque key={k} n={h} cx={cx} primero={k === 0} />)}
        </View>
      )
    case 'horizontalRule':
      return <View style={{ borderBottomWidth: 1, borderBottomColor: LINEA, marginVertical: 8 }} />
    case 'table': {
      const columnas = Math.max(1, (hijos[0]?.content ?? []).reduce((t, c) => t + (typeof c.attrs?.colspan === 'number' ? c.attrs.colspan : 1), 0))
      return (
        <View style={{ marginVertical: 6 }}>
          {hijos.map((fila, i) => (
            <View key={i} wrap={!corto(fila)} style={{ flexDirection: 'row' }}>
              {(fila.content ?? []).map((c, k) => {
                const span = typeof c.attrs?.colspan === 'number' ? c.attrs.colspan : 1
                // Sin bordes, como en el documento de el sistema de referencia; las columnas se reparten el ancho por igual.
                return <View key={k} style={{ width: (cx.ancho * span) / columnas, paddingRight: 8, paddingVertical: 2 }}>{(c.content ?? []).map((h, j) => <Bloque key={j} n={h} cx={{ ...cx, ancho: (cx.ancho * span) / columnas - 8 }} primero={j === 0} />)}</View>
              })}
            </View>
          ))}
        </View>
      )
    }
    case 'image': {
      const ruta = typeof n.attrs?.ruta === 'string' ? n.attrs.ruta : ''
      const img = cx.imagenes?.[ruta]
      if (!img) return null // sin la imagen traída no se dibuja nada (conImagenes hace fallar el documento si falta una elegida)
      const { ancho, alto } = tamanoImagen(img, typeof n.attrs?.ancho === 'number' ? n.attrs.ancho : null, cx.ancho, MAX_ALTO_IMAGEN)
      return <View wrap={false} style={{ marginVertical: 6 }}><Image src={img.dato} style={{ width: ancho, height: alto }} /></View>
    }
    default: return null // notaInterna y todo lo desconocido no se imprimen
  }
}

/** Los nodos ya armados (documento/anexos.ts, armarDocumento) dibujados con los estilos del documento. `color` es el color de la clínica legible sobre blanco. */
export function ArbolPdf({ nodos, color, imagenes }: { nodos: Nodo[]; color: string; imagenes?: Record<string, ImagenDocumento> }) {
  return <>{nodos.map((n, i) => <Bloque key={i} n={n} cx={{ color, imagenes, ancho: ANCHO }} />)}</>
}
