import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { armarDocumento, armarOpcionesDePago } from '../../documento/anexos'
import { esColorHex, rutasDeImagenes, TAMANOS, type Nodo } from '../../documento/arbol'
import { verArchivo } from '../../lib/db'
import { formatearMonto } from '../../lib/montos'

const ALINEA = { center: 'center', right: 'right', justify: 'justify' } as const

/** Un trozo de texto con sus marcas, como las dibuja el PDF: la negrita con cursiva sale solo en negrita. Nunca HTML: cada marca es un elemento de React con colores ya validados. */
function Trozo({ n, enNegrita = false }: { n: Nodo; enNegrita?: boolean }) {
  const marcas = n.marks ?? []
  const tiene = (t: string) => marcas.some((m) => m.type === t)
  const ts = marcas.find((m) => m.type === 'textStyle')?.attrs as { color?: string; tamano?: string } | undefined
  const hl = marcas.find((m) => m.type === 'highlight')?.attrs as { color?: string } | undefined
  const negrita = enNegrita || tiene('bold')
  const deco = [tiene('underline') ? 'underline' : '', tiene('strike') ? 'line-through' : ''].filter(Boolean).join(' ')
  const estilo: CSSProperties = {
    ...(negrita ? { fontWeight: 700 } : {}), ...(tiene('italic') && !negrita ? { fontStyle: 'italic' } : {}), ...(deco ? { textDecoration: deco } : {}),
    ...(esColorHex(ts?.color) ? { color: ts.color } : {}), ...(esColorHex(hl?.color) ? { backgroundColor: hl.color } : {}),
    ...(ts?.tamano && Object.hasOwn(TAMANOS, ts.tamano) ? { fontSize: `${TAMANOS[ts.tamano as keyof typeof TAMANOS]}em` } : {}),
  }
  return <span style={estilo}>{n.text}</span>
}
const EnLinea = ({ nodos, enNegrita }: { nodos: Nodo[]; enNegrita?: boolean }) => <>{nodos.map((n, i) => (n.type === 'hardBreak' ? <br key={i} /> : n.type === 'text' ? <Trozo key={i} n={n} enNegrita={enNegrita} /> : null))}</>

/** Los nodos del documento armado como React, con lo mismo que el PDF: viñetas y números (la vista previa de el sistema de referencia los pierde), cita con barra, tabla sin bordes, línea, imagen. */
function Bloque({ n, imagenes }: { n: Nodo; imagenes: Record<string, string> }): ReactNode {
  const hijos = n.content ?? []
  const alinear = typeof n.attrs?.textAlign === 'string' && Object.hasOwn(ALINEA, n.attrs.textAlign) ? ALINEA[n.attrs.textAlign as keyof typeof ALINEA] : undefined
  const sangria = typeof n.attrs?.sangria === 'number' ? n.attrs.sangria * 24 : undefined
  const estilo: CSSProperties = { textAlign: alinear, marginLeft: sangria }
  switch (n.type) {
    case 'heading': {
      const nivel = n.attrs?.level
      if (nivel === 1) return <h3 style={estilo} className="mt-3 mb-1.5 text-2xl font-bold" ><EnLinea nodos={hijos} enNegrita /></h3>
      if (nivel === 3) return <h5 style={estilo} className="mt-2 font-bold"><EnLinea nodos={hijos} enNegrita /></h5>
      return <h4 style={estilo} className="mt-3 text-lg font-semibold"><EnLinea nodos={hijos} enNegrita /></h4>
    }
    case 'paragraph': return hijos.length === 0 ? <p className="mt-2 h-5" aria-hidden="true" /> : <p style={estilo} className="mt-2"><EnLinea nodos={hijos} /></p>
    case 'aviso': return <p className="my-2 rounded-[8px] bg-[#FFF6E0] p-2 text-[0.85rem] text-[#7A4B00]"><EnLinea nodos={hijos} /></p>
    case 'bulletList': case 'orderedList': {
      const inicio = typeof n.attrs?.start === 'number' ? n.attrs.start : 1
      return <>{hijos.map((item, i) => (
        <div key={i} className="mt-0.5 flex gap-2">
          <span aria-hidden="true" className={`shrink-0 ${n.type === 'orderedList' ? 'w-5' : 'w-3'}`}>{n.type === 'orderedList' ? `${inicio + i}.` : '•'}</span>
          <div className="min-w-0 flex-1">{(item.content ?? []).map((h, k) => <Bloque key={k} n={h} imagenes={imagenes} />)}</div>
        </div>
      ))}</>
    }
    case 'blockquote': return <div className="my-2 border-l-[3px] border-accion bg-[#F4F6F8] py-1 pl-3 pr-2">{hijos.map((h, k) => <Bloque key={k} n={h} imagenes={imagenes} />)}</div>
    case 'horizontalRule': return <hr className="my-3 border-linea" />
    case 'table': return (
      <div className="my-2 overflow-x-auto"><table className="w-full table-fixed"><tbody>{hijos.map((fila, i) => (
        <tr key={i}>{(fila.content ?? []).map((c, k) => <td key={k} colSpan={typeof c.attrs?.colspan === 'number' ? c.attrs.colspan : 1} className="pr-3 align-top">{(c.content ?? []).map((h, j) => <Bloque key={j} n={h} imagenes={imagenes} />)}</td>)}</tr>
      ))}</tbody></table></div>
    )
    case 'image': {
      const url = typeof n.attrs?.ruta === 'string' ? imagenes[n.attrs.ruta] : undefined
      const ancho = typeof n.attrs?.ancho === 'number' ? `${n.attrs.ancho}%` : undefined
      return url ? <img src={url} alt={typeof n.attrs?.alt === 'string' ? n.attrs.alt : ''} style={{ width: ancho }} className="my-2 h-auto max-w-full" /> : null
    }
    default: return null // notaInterna y lo desconocido no se muestran, igual que en el papel
  }
}

/** Las direcciones firmadas de las imágenes del documento (solo sirven para mostrarlas aquí; el PDF lleva el archivo mismo). */
function useImagenes(nodos: Nodo[]) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const rutas = rutasDeImagenes(nodos).join('|')
  useEffect(() => {
    let vivo = true
    void Promise.all(rutas.split('|').filter(Boolean).map(async (r) => [r, (await verArchivo(r)) ?? ''] as const)).then((p) => { if (vivo) setUrls(Object.fromEntries(p)) })
    return () => { vivo = false }
  }, [rutas])
  return urls
}

/**
 * Cómo sale un documento en el papel del paciente: los mismos pasos que el PDF (armarAnexo y bloques de documento/), con datos de ejemplo.
 * Lo de arriba de la línea --- (notas para el doctor) no sale, y los datos que no hay quedan como línea para llenar a mano.
 */
export function VistaDocumento({ titulo, texto, clave, clinicaNombre, clinicaId }: { titulo: string; texto: string; clave: string | null; clinicaNombre: string; clinicaId?: string }) {
  if (clave === 'opciones-pago') {
    const tarjetas = armarOpcionesDePago(texto, {
      fechaVencimiento: '15 de enero de 2027', montoTotal: formatearMonto(1200000), detalle: 'Incluye los controles mensuales.',
      cuotas: [{ nombre: 'Ortodoncia con brackets', prima: formatearMonto(300000), meses: '18', mensualidad: formatearMonto(50000), total: formatearMonto(1200000) }],
    })
    return (
      <Hoja>
        <p className="text-xs font-semibold uppercase tracking-wide text-secundario">Anexo</p>
        <h3 className="mb-3 text-2xl font-bold">{titulo}</h3>
        {tarjetas.length === 0 && <p className="text-secundario">Este texto no tiene opciones: el documento no llevaría esta hoja.</p>}
        {tarjetas.map((b) => <div key={b.titulo} className="mb-3 rounded-[10px] border border-linea p-3"><h4 className="font-semibold">{b.titulo}</h4><p className="mt-1">{b.texto}</p></div>)}
        <Ejemplo />
      </Hoja>
    )
  }
  return <VistaDeArbol titulo={titulo} texto={texto} clinicaNombre={clinicaNombre} clinicaId={clinicaId} />
}

function VistaDeArbol({ titulo, texto, clinicaNombre, clinicaId }: { titulo: string; texto: string; clinicaNombre: string; clinicaId?: string }) {
  const nodos = armarDocumento(texto, {
    clinica_nombre: clinicaNombre, paciente_nombre: 'Ana Mora Vargas', paciente_cedula: '1-2345-6789', fecha: '15 de diciembre de 2026',
    tratamiento_nombre: 'Plan de tratamiento', monto_total: formatearMonto(1200000), fecha_vencimiento: '15 de enero de 2027', profesional_nombre: 'Dr. Ejemplo',
  }, false, clinicaId)
  const imagenes = useImagenes(nodos)
  if (nodos.length === 0) return <Hoja><p className="text-secundario">Sin texto: este documento no saldría.</p></Hoja>
  return (
    <Hoja>
      {!nodos.some((n) => n.type === 'heading' && n.attrs?.level === 1) && <><p className="text-xs font-semibold uppercase tracking-wide text-secundario">Anexo</p><h3 className="mb-2 text-2xl font-bold text-accion">{titulo}</h3></>}
      {nodos.map((n, i) => <Bloque key={i} n={n} imagenes={imagenes} />)}
      <Ejemplo />
    </Hoja>
  )
}

const Hoja = ({ children }: { children: React.ReactNode }) => (
  <div role="region" aria-label="Vista previa del documento" className="rounded-[12px] border border-linea bg-white p-5 text-[0.95rem] leading-relaxed shadow-inner sm:p-7">{children}</div>
)
const Ejemplo = () => <p className="mt-5 border-t border-linea pt-3 text-xs text-secundario">Los datos del paciente son de ejemplo: en cada plan salen los suyos.</p>
