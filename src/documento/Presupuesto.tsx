// El documento que recibe el paciente (spec §6), en este orden: portada, su situación hoy, qué tiene explicado, qué vamos a hacer, qué es cada tratamiento,
// condiciones y anexos. Solo dibuja los DatosPresupuesto que le llegan: no consulta nada ni calcula precios por su cuenta (los montos salen de calcularPlan).
// Reglas de la hoja: tamaño carta o A4 según la clínica (Preferencias); nada de rayas largas; las filas de la tabla, las tarjetas de dibujos y los bloques de firma no se parten entre páginas.
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { Children, type ReactNode } from 'react'
import { etiquetaDientes } from '../lib/diagnostico'
import { listaDientes, nomenclaturaActiva } from '../lib/nomenclatura'
import { esColones } from '../../supabase/functions/_shared/moneda.ts'
import { textoOpcion } from '../lib/pestanas'
import { formatearMonto, formatearFecha, textoDescuento } from '../lib/montos'
import { tituloDeEtapa } from '../lib/etapasOrden'
import { rotuloTotal, textoFechaRealizacion } from '../lib/fechaYTotal'
import { calcularPlan, calcularPlanEnCuotas, montoDescuento, netoItem, NOTA_DESCUENTOS_EN_CUOTAS, textoTotalEnCuotas, totalItem, type Descuento, type Rango } from '../lib/totales'
import { armarDocumento, armarOpcionesDePago, CONDICIONES, frasesDeVigencia, textoDeCondicion, TIPO_DE_TRATAMIENTO_DEL_DOCUMENTO } from './anexos'
import { claveDeTratamiento } from '../dentadura/mapa'
import { formatoDe, hayPaginaDeFotos, montosVisibles, reporteDe, type FotosDocumento, type Opciones } from './reporte'
import { colorClinica, colorLegible, colorSuave } from './color'
import { anchoParaAlto, Dentadura, type EstadoDibujo } from './dibujos/Dentadura'
import { Maloclusion, tieneDibujo } from './dibujos/Maloclusiones'
import { RuedaConLista } from './dibujos/Rueda'
import { armarDentaduras, type Dentaduras } from './dentaduras'
import { ArbolPdf } from './ArbolPdf'
import type { Nodo } from './arbol.ts'
import type { AnexoDocumento, DatosPresupuesto, DiagnosticoDocumento, ItemDocumento } from './tipos'
import { FABRICA } from './fabrica'

export const NOTA_IMPUESTOS = 'Los montos indicados no incluyen el impuesto al valor agregado, que se aplicará por aparte cuando corresponda conforme a la legislación vigente.'

const TINTA = '#14171A'
const GRIS = '#5F6670'
const LINEA = '#E3E6E9'
const ANCHO = 516 // ancho del contenido en las dos hojas: el margen lateral se ajusta (carta 48 pt, A4 unos 40) para que nada de adentro cambie de medida
/** Las dos hojas que ofrece la clínica, en puntos. */
const HOJAS = { carta: { size: 'LETTER', ancho: 612, alto: 792 }, a4: { size: 'A4', ancho: 595.28, alto: 841.89 } } as const
const hojaDe = (d: DatosPresupuesto) => {
  const h = HOJAS[d.clinica.hoja === 'a4' ? 'a4' : 'carta']
  return { ...h, margen: (h.ancho - ANCHO) / 2 }
}
const ANCHO_MONTO = 130

const e = StyleSheet.create({
  pagina: { fontFamily: 'DM Sans', fontSize: 9.5, color: TINTA, lineHeight: 1.5, paddingTop: 44, paddingBottom: 60, paddingHorizontal: 48 },
  banda: { position: 'absolute', top: 0, left: 0, right: 0, height: 6 },
  pie: { position: 'absolute', top: 748, left: 48, right: 48, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7.5, color: GRIS, borderTopWidth: 1, borderTopColor: LINEA, paddingTop: 7 },
  kicker: { fontSize: 8, fontWeight: 700, letterSpacing: 1.1, textTransform: 'uppercase' },
  h1: { fontSize: 20, fontWeight: 700, letterSpacing: -0.3, lineHeight: 1.2, marginTop: 3 },
  h2: { fontSize: 12, fontWeight: 700, marginBottom: 3 },
  seccion: { marginTop: 22 },
  parrafo: { marginTop: 3 },
  suave: { color: GRIS },
  chico: { fontSize: 8, color: GRIS },
  tarjeta: { marginTop: 9, paddingTop: 9, borderTopWidth: 1, borderTopColor: LINEA },
  fila: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: LINEA },
  nombre: { width: ANCHO - ANCHO_MONTO - 14 },
  monto: { width: ANCHO_MONTO + 14, textAlign: 'right' },
  etiqueta: { fontSize: 6.5, fontWeight: 700, letterSpacing: 0.6, lineHeight: 1, borderWidth: 1, borderRadius: 3, paddingHorizontal: 4, paddingTop: 3, paddingBottom: 2 },
  firma: { borderTopWidth: 1, borderTopColor: '#8A9199', paddingTop: 4, fontSize: 8, color: GRIS },
})

const rangoTexto = (r: Rango) => (r.min === r.max ? formatearMonto(r.min) : `${formatearMonto(r.min)} a ${formatearMonto(r.max)}`)
const sinLinea = (v: string | null | undefined) => v?.trim() || null

function lista(textos: string[]): string {
  return textos.length <= 1 ? (textos[0] ?? '') : `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}`
}
const textoCaras = (caras: string[]) => (caras.length === 0 ? '' : `${caras.length === 1 ? 'cara' : 'caras'} ${lista(caras)}`)
const textoDientes = (d: number[]) => etiquetaDientes(d).replace(/^D/, 'd')
const partesDelDiente = (d: { dientes: number[]; caras: string[] }) => [textoDientes(d.dientes), textoCaras(d.caras)].filter(Boolean).join(', ')

/** Lo que se lee del hallazgo: el nombre que escribió quien diagnosticó (un "Otro diagnóstico") o el del catálogo. */
const nombreVisible = (h: Pick<DiagnosticoDocumento, 'nombre' | 'nombreLibre'>) => h.nombreLibre ?? h.nombre
/** Qué hallazgo es de verdad: un diagnóstico libre nunca se junta con uno del catálogo aunque se llamen igual. */
export const claveHallazgo = (h: Pick<DiagnosticoDocumento, 'nombre' | 'nombreLibre'>) => (h.nombreLibre ? `libre|${h.nombre}|${h.nombreLibre}` : `catalogo|${h.nombre}`)
/** Nombres que salen dos veces en la lista siendo hallazgos distintos (uno libre y uno del catálogo): ahí se marca cuál lo anotó el dentista. */
const nombresChocan = (hs: Pick<DiagnosticoDocumento, 'nombre' | 'nombreLibre'>[]) => {
  const claves = new Map<string, Set<string>>()
  for (const h of hs) claves.set(nombreVisible(h), (claves.get(nombreVisible(h)) ?? new Set()).add(claveHallazgo(h)))
  return new Set([...claves].filter(([, c]) => c.size > 1).map(([n]) => n))
}
const ANOTADO = 'anotado por el dentista'
/** Grado o estado marcado, con palabras ("Moderado", "Con pérdida de hueso"); vacío si no se marcó nada. La ubicación (corona, raíz) no es un grado ni un estado: va en "Dónde". */
export const gradoOEstado = (h: Pick<DiagnosticoDocumento, 'opcion'>) => (h.opcion && h.opcion.tipo !== 'ubicacion' ? textoOpcion(h.opcion.valor) : '')
/** Columna "Cara": las caras marcadas y, si se eligió, la ubicación (corona, raíz). Vacía si no hay ninguna. */
export const caraOUbicacion = (h: Pick<DiagnosticoDocumento, 'caras' | 'opcion'>) =>
  [...h.caras, h.opcion?.tipo === 'ubicacion' ? textoOpcion(h.opcion.valor).toLowerCase() : ''].filter(Boolean).join(', ')

const descuentoTexto = (d: NonNullable<Descuento>) => `${d.nombre}${d.tipo === 'porcentaje' ? ` (${d.valor}%)` : ''}`

/** El título viaja siempre con los dos primeros elementos de su sección: nunca queda un título solo al pie de una página. */
function Seccion({ titulo, color, children }: { titulo: string; color: string; children: ReactNode }) {
  const [primero, segundo, ...resto] = Children.toArray(children)
  return (
    <View style={e.seccion}>
      <View wrap={false}>
        <View style={{ width: 22, height: 2.5, backgroundColor: color, marginBottom: 5 }} />
        <Text style={e.h1}>{titulo}</Text>
        {primero}
        {segundo}
      </View>
      {resto}
    </View>
  )
}

// Con `top` (44 pt antes del borde de abajo): con `bottom`, react-pdf no dibujaba el pie en las páginas de contenido largo.
const pie = (d: DatosPresupuesto) => (
  <View fixed style={[e.pie, { top: hojaDe(d).alto - 44, left: hojaDe(d).margen, right: hojaDe(d).margen }]}>
    <Text style={{ maxWidth: '40%' }}>{d.clinica.nombre}  ·  Plan de {d.paciente.nombre}</Text>
    {/* Solo en la última página. Centrado sobre la línea entera; el texto de la izquierda tiene tope para no pisarlo. */}
    <Text style={{ position: 'absolute', left: 0, right: 0, top: 7, textAlign: 'center' }} render={({ pageNumber, totalPages }) => (pageNumber === totalPages ? '' : '')} />
    <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
  </View>
)

function Portada({ d, color, legible, dent, conRueda, conPrecios }: { d: DatosPresupuesto; color: string; legible: string; dent: Dentaduras; conRueda: boolean; conPrecios: boolean }) {
  const { clinica, plan, paciente, encargado, profesional } = d
  const contacto = [sinLinea(clinica.direccion), sinLinea(clinica.telefonos) && `Teléfonos: ${clinica.telefonos}`, sinLinea(clinica.correo)].filter(Boolean)
  return (
    <Page size={hojaDe(d).size} style={[e.pagina, { paddingTop: 54, paddingBottom: 48, paddingHorizontal: hojaDe(d).margen }]}>
      <View style={[e.banda, { backgroundColor: color, height: 10 }]} />
      <View style={{ minHeight: 56 }}>
        {clinica.logo ? <Image src={clinica.logo} style={{ width: 190, height: 56, objectFit: 'contain', objectPositionX: 0 }} /> : <Text style={{ fontSize: 22, fontWeight: 700, color: legible, lineHeight: 1.2, marginBottom: 6 }}>{clinica.nombre}</Text>}
        {clinica.logo && <Text style={{ fontSize: 11, fontWeight: 700, marginTop: 6 }}>{clinica.nombre}</Text>}
        {contacto.map((l) => <Text key={l} style={e.chico}>{l}</Text>)}
      </View>
      <View style={{ marginTop: 22 }}>
        <Text style={[e.kicker, { color: legible }]}>Plan de tratamiento</Text>
        <Text style={{ fontSize: 32, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.12, marginTop: 8 }}>{plan.nombre}</Text>
        <View style={{ width: 40, height: 3, backgroundColor: color, marginTop: 18 }} />
        <Text style={{ fontSize: 14, marginTop: 20 }}>Para <Text style={{ fontWeight: 700 }}>{paciente.nombre}</Text></Text>
        {encargado && <Text style={{ fontSize: 10.5, color: GRIS, marginTop: 2 }}>Encargado: {encargado.nombre}</Text>}
        <Text style={{ fontSize: 10.5, color: GRIS, marginTop: 8 }}>{formatearFecha(plan.fecha)}</Text>
        {plan.numero && <Text style={{ fontSize: 10.5, color: GRIS }}>Presupuesto N.º {plan.numero}</Text>}
        <Text style={{ fontSize: 10.5, color: GRIS }}>Válido hasta el {formatearFecha(plan.vencimiento)}</Text>
        <Text style={{ fontSize: 10.5, marginTop: 12, width: 380, color: GRIS, lineHeight: 1.5 }}>Este documento le explica qué encontramos en su revisión, qué le recomendamos hacer{conPrecios ? ', cuánto cuesta y cómo se puede pagar' : ''}. Léalo con calma y pregúntenos lo que quiera.</Text>
      </View>
      {dent.hayRueda && conRueda && (
        <View style={{ marginTop: 12 }} wrap={false}>
          <Text style={[e.kicker, { color: legible, marginBottom: 4 }]}>Su diagnóstico de un vistazo</Text>
          <RuedaConLista rueda={dent.rueda} ancho={ANCHO} sinClasificar={dent.sinClasificar} />
        </View>
      )}
      <View style={{ position: 'absolute', left: hojaDe(d).margen, right: hojaDe(d).margen, bottom: 40, borderTopWidth: 1, borderTopColor: LINEA, paddingTop: 8 }}>
        <Text style={{ fontWeight: 700 }}>{profesional.nombre}</Text>
        <Text style={e.chico}>{profesional.codigo ? `Código del Colegio de Cirujanos Dentistas: ${profesional.codigo}` : clinica.nombre}</Text>
      </View>
    </Page>
  )
}

/** Una línea discreta que dice con qué sistema se numeran los dientes del papel (la clínica lo elige en Preferencias). */
const NOTA_NUMERACION = () => (nomenclaturaActiva() === 'Universal' ? 'Los dientes llevan la numeración Universal (americana).' : '')
const ANILLO = 'El anillo gris punteado marca un diente con algo que no tiene dibujo en esta imagen'
const NOTA_REFERENCIA = 'Los dientes tenues aparecen solo como referencia: no indican qué dientes tiene hoy el paciente.'

/** Una página con tres dentaduras una debajo de otra: cómo luce una sana, cómo está la del paciente y cómo quedaría con lo planeado (en azul). Solo sale con diagnóstico. */
function TresDentaduras({ dent, color }: { dent: Dentaduras; color: string }) {
  // Cada dibujo cabe en un tercio de la hoja: el ancho se reparte según lo alto que sea (la dentición de leche es más alta que ancha).
  // Con dentición mixta no hay dentadura "sana" de referencia (serían 52 dientes) y cada dibujo son dos: el contenido pasa a una segunda página si no cabe.
  const ancho = dent.mixta ? 330 : anchoParaAlto(dent.den, 165)
  const figura = (titulo: string, nota: string, estado: EstadoDibujo) => (
    <View wrap={false} style={{ marginTop: 12 }}>
      <Text style={[e.h2, { marginBottom: 4 }]}>{titulo}<Text style={{ fontSize: 8, fontWeight: 400, color: GRIS }}>{`   ${nota}`}</Text></Text>
      <View style={{ alignItems: 'center' }}><Dentadura mixta={dent.mixta} den={dent.den} estado={estado} ancho={ancho} /></View>
    </View>
  )
  return (
    <Seccion titulo={dent.mixta ? 'Su boca, en dos imágenes' : 'Su boca, en tres imágenes'} color={color}>
      <Text style={[e.parrafo, e.suave]}>
        {dent.mixta ? 'De arriba hacia abajo: su situación hoy y cómo quedaría con lo que le proponemos.' : 'De arriba hacia abajo: una dentadura sana, la suya hoy y cómo quedaría con lo que le proponemos.'} Lo planeado va en azul{dent.hayOpcional ? '; lo opcional, más claro y punteado' : ''}.{dent.mixta ? ` ${NOTA_REFERENCIA}` : ''}{NOTA_NUMERACION() ? ` ${NOTA_NUMERACION()}` : ''}
      </Text>
      {!dent.mixta && figura('Una dentadura sana', 'Como referencia.', {})}
      {figura('Su situación actual', dent.sinDibujoDiagnostico.length > 0 ? `Lo que encontramos. ${ANILLO}.` : 'Lo que encontramos al revisarle.', { diagnostico: dent.diagnostico, sinDibujo: dent.sinDibujoDiagnostico })}
      {figura('Lo que le proponemos', dent.sinDibujoPlan.length > 0 ? `Con lo planeado en azul. ${ANILLO}.` : 'Su situación actual, con lo planeado en azul.', { diagnostico: dent.diagnostico, plan: dent.plan, sinDibujo: dent.sinDibujoPlan })}
    </Seccion>
  )
}

/** Un número de pieza que no existe no se pierde en silencio: se dice que quedó sin dibujo. */
const notaInvalidas = (piezas: number[]) => `${piezas.length === 1 ? 'Pieza' : 'Piezas'} sin dibujo: ${listaDientes(piezas)}.`

const COL_DX = { hallazgo: 112, dientes: 56, cara: 90, estado: 78, obs: 180 } // suman el ancho del contenido (516)
/** El diagnóstico como tabla, en el orden de la lista de la asistente: qué se encontró, en qué dientes y cara, su grado o estado si se marcó (nunca uno inventado) y la observación de la clínica, una sola vez por fila. */
/** Una fila corta no se parte entre páginas; con una observación larga sí, porque en 180 pt de ancho una de ~1.800 caracteres no cabe en una hoja y se perdería el final. */
const partida = (h: Pick<DiagnosticoDocumento, 'observaciones'>) => (sinLinea(h.observaciones)?.length ?? 0) > 600
function TablaDiagnostico({ hallazgos }: { hallazgos: DiagnosticoDocumento[] }) {
  const chocan = nombresChocan(hallazgos)
  const cab = { fontSize: 8, fontWeight: 700, color: GRIS } as const
  const encabezado = (
    <View minPresenceAhead={60} style={{ flexDirection: 'row', marginTop: 8, paddingBottom: 3, borderBottomWidth: 1, borderBottomColor: GRIS }}>
      <Text style={[cab, { width: COL_DX.hallazgo }]}>Hallazgo</Text>
      <Text style={[cab, { width: COL_DX.dientes }]}>Dientes</Text>
      <Text style={[cab, { width: COL_DX.cara }]}>Cara o ubicación</Text>
      <Text style={[cab, { width: COL_DX.estado }]}>Grado o estado</Text>
      <Text style={[cab, { width: COL_DX.obs }]}>Observaciones</Text>
    </View>
  )
  const columnas = (h: DiagnosticoDocumento, conObs: boolean) => (
    <>
      <Text style={{ width: COL_DX.hallazgo, fontWeight: 700, paddingRight: 6 }}>{nombreVisible(h)}{h.nombreLibre && chocan.has(nombreVisible(h)) ? <Text style={{ fontWeight: 400, color: GRIS }}>{` (${ANOTADO})`}</Text> : ''}</Text>
      <Text style={{ width: COL_DX.dientes, paddingRight: 6 }}>{listaDientes(h.dientes)}</Text>
      <Text style={{ width: COL_DX.cara, paddingRight: 6 }}>{caraOUbicacion(h)}</Text>
      <Text style={{ width: COL_DX.estado, paddingRight: 6 }}>{gradoOEstado(h)}</Text>
      <Text style={{ width: COL_DX.obs }}>{conObs ? (sinLinea(h.observaciones) ?? '') : ''}</Text>
    </>
  )
  // Una observación larga se parte entre páginas. Partir la fila entera dejaba el nombre del hallazgo en el último tramo (react-pdf reparte cada columna por su cuenta):
  // por eso, si es larga, la fila de datos va entera y sin partirse (nombre, dientes, cara y estado juntos, siempre en el primer tramo) y la observación sigue debajo, a lo ancho.
  const fila = (h: DiagnosticoDocumento, i: number) => partida(h)
    ? (
      <View key={i} style={{ borderBottomWidth: 1, borderBottomColor: LINEA, paddingVertical: 4 }}>
        <View wrap={false} style={{ flexDirection: 'row' }}>{columnas(h, false)}</View>
        <Text style={{ marginTop: 3 }}><Text style={{ fontWeight: 700, color: GRIS }}>Observaciones: </Text>{sinLinea(h.observaciones)}</Text>
      </View>
    )
    : <View key={i} style={{ flexDirection: 'row', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: LINEA }}>{columnas(h, true)}</View>
  return (
    <View>
      <View wrap={partida(hallazgos[0])}>{encabezado}{fila(hallazgos[0], 0)}</View>
      {hallazgos.slice(1).map((h, i) => <View key={i + 1} wrap={partida(h)}>{fila(h, i + 1)}</View>)}
    </View>
  )
}

function SituacionHoy({ d, color, legible, dent }: { d: DatosPresupuesto; color: string; legible: string; dent: Dentaduras }) {
  const dibujos = d.ortodoncia?.hallazgos.filter((h) => tieneDibujo(h.clave)) ?? []
  const otros = d.ortodoncia?.hallazgos.filter((h) => !tieneDibujo(h.clave)) ?? []
  return (
    <Seccion titulo="Su situación hoy" color={color}>
      <Text style={[e.parrafo, e.suave]}>Esto es lo que encontramos al revisarle{dent.hayDiagnostico ? ', sobre el dibujo de sus dientes con su número' : ''}.{dent.hayDiagnostico && NOTA_NUMERACION() ? ` ${NOTA_NUMERACION()}` : ''}{dent.sinDibujoDiagnostico.length > 0 ? ` ${ANILLO}: lo explica la lista.` : ''}{dent.mixta ? ` ${NOTA_REFERENCIA}` : ''}</Text>
      {dent.hayDiagnostico && <View style={{ marginTop: 10, alignItems: 'center' }} wrap={false}><Dentadura mixta={dent.mixta} den={dent.den} estado={{ diagnostico: dent.diagnostico, sinDibujo: dent.sinDibujoDiagnostico }} ancho={dent.mixta ? 360 : anchoParaAlto(dent.den, 195)} /></View>}
      {dent.invalidasDiagnostico.length > 0 && <Text style={[e.chico, { marginTop: 6 }]}>{notaInvalidas(dent.invalidasDiagnostico)}</Text>}
      {d.hallazgos.length > 0 && <TablaDiagnostico hallazgos={d.hallazgos} />}
      {(dibujos.length > 0 || otros.length > 0) && (
        <View style={{ marginTop: 16 }}>
          <Text style={[e.h2, { color: legible }]} minPresenceAhead={160}>Su mordida</Text>
          {dibujos.map((h) => (
            <View key={h.clave} wrap={false} style={e.tarjeta}>
              <Text style={{ fontWeight: 700, marginBottom: 5 }}>{h.titulo}</Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View style={{ width: 240 }}>
                  <Maloclusion clave={h.clave} caso={false} color={color} ancho={240} />
                  <Text style={[e.chico, { textAlign: 'center' }]}>Así debería ser</Text>
                </View>
                <View style={{ width: 240 }}>
                  <Maloclusion clave={h.clave} caso color={color} ancho={240} />
                  <Text style={[e.chico, { textAlign: 'center', color: legible, fontWeight: 700 }]}>Así está usted</Text>
                </View>
              </View>
            </View>
          ))}
          {otros.map((h, i) => (
            <View key={h.clave} wrap={false} style={{ flexDirection: 'row', marginTop: i === 0 && dibujos.length === 0 ? 4 : 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, marginTop: 3, marginRight: 7 }} />
              <Text style={{ width: ANCHO - 15 }}>{h.titulo}</Text>
            </View>
          ))}
        </View>
      )}
      {sinLinea(d.ortodoncia?.observaciones) && <Text style={[e.parrafo, e.suave, { marginTop: 10 }]}>Nota de la clínica: {d.ortodoncia?.observaciones}</Text>}
    </Seccion>
  )
}

function QueTieneExplicado({ d, color }: { d: DatosPresupuesto; color: string }) {
  // Un hallazgo marcado en varios dientes se explica una sola vez, con todos sus dientes.
  // La observación de cada hallazgo ya va en su fila de la tabla del diagnóstico: aquí no se repite.
  const chocan = nombresChocan(d.hallazgos)
  const porNombre = new Map<string, { titulo: string; detalles: string[]; texto: string | null }>()
  for (const h of d.hallazgos) {
    const titulo = nombreVisible(h) + (h.nombreLibre && chocan.has(nombreVisible(h)) ? ` (${ANOTADO})` : '')
    const x = porNombre.get(claveHallazgo(h)) ?? { titulo, detalles: [], texto: h.texto }
    if (partesDelDiente(h)) x.detalles.push(partesDelDiente(h))
    porNombre.set(claveHallazgo(h), x)
  }
  const entradas = [
    ...porNombre.values(),
    ...(d.ortodoncia?.hallazgos ?? []).map((h) => ({ titulo: h.titulo, detalles: [] as string[], texto: h.texto })),
  ].filter((x) => sinLinea(x.texto))
  if (entradas.length === 0) return null
  return (
    <Seccion titulo="Qué tiene, explicado" color={color}>
      {entradas.map((x, i) => (
        <View key={i} wrap={false} style={e.tarjeta}>
          <Text style={e.h2}>{x.titulo}{x.detalles.length > 0 ? <Text style={{ fontWeight: 400, color: GRIS }}>{`  (${x.detalles.join('; ')})`}</Text> : ''}</Text>
          {sinLinea(x.texto) && <Text>{x.texto}</Text>}
        </View>
      ))}
    </Seccion>
  )
}

/** `monto`: si la fila lleva sus precios (el interruptor «Precio de cada tratamiento»); sin él no sale ninguna cifra de la fila, ni el detalle de cuotas ni «2 × precio». `fechas`: si sale la fecha de realización. */
function FilaItem({ item, legible, monto, fechas }: { item: ItemDocumento; legible: string; monto: boolean; fechas: boolean }) {
  const c = item.cuotas
  const quita = monto ? totalItem(item) - netoItem(item) : 0
  const detalle = [
    item.dientes.length > 0 ? etiquetaDientes(item.dientes) : '',
    monto && item.unidad === 'cuotas' && c ? `Prima ${formatearMonto(c.prima)} y ${c.meses} mensualidades de ${formatearMonto(c.mensualidad)}` : '',
    monto && item.unidad !== 'cuotas' && (item.cantidad > 1 || (item.unidad === 'diente' && item.dientes.length > 0 && item.cantidad !== item.dientes.length)) ? `${item.cantidad} × ${formatearMonto(item.precio)}` : '',
    sinLinea(item.nota) ?? '',
    (fechas && textoFechaRealizacion(item.fecha)) || '', // vacía o inválida = no sale nada
  ].filter(Boolean)
  // Con descuento propio la fila muestra el precio sin descuento, lo que se descuenta y lo que queda: el paciente puede hacer la resta.
  // En cuotas el monto de la fila es lo que suman prima y mensualidades, y lo que queda es el precio de contado.
  return (
    <View wrap={false}>
      <View style={[e.fila, quita > 0 ? { borderBottomWidth: 0, paddingBottom: 2 } : {}]}>
        <View style={monto ? e.nombre : { width: ANCHO }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontWeight: 700 }}>{item.nombre}</Text>
            {item.opcional && <Text style={[e.etiqueta, { marginLeft: 7, color: legible, borderColor: legible }]}>OPCIONAL</Text>}
          </View>
          {detalle.map((l) => <Text key={l} style={e.chico}>{l}</Text>)}
        </View>
        {monto && <Text style={e.monto}>{formatearMonto(totalItem(item))}</Text>}
      </View>
      {quita > 0 && item.descuento && (
        <>
          <View style={[e.fila, { borderBottomWidth: 0, paddingVertical: 1 }]}>
            <Text style={[e.nombre, { color: legible }]}>Descuento: {descuentoTexto(item.descuento)}</Text>
            <Text style={[e.monto, { color: legible }]}>-{formatearMonto(quita)}</Text>
          </View>
          <View style={e.fila}>
            <Text style={[e.nombre, e.suave]}>{item.unidad === 'cuotas' ? 'Precio de contado' : 'Con descuento'}</Text>
            <Text style={[e.monto, { fontWeight: 700 }]}>{formatearMonto(netoItem(item))}</Text>
          </View>
        </>
      )}
    </View>
  )
}

function QueVamosAHacer({ d, color, legible, dent, op }: { d: DatosPresupuesto; color: string; legible: string; dent: Dentaduras; op: Opciones }) {
  const m = montosVisibles(op)
  const calculo = calcularPlan(d.etapas, d.items, d.descuentoPlan)
  const etapas = [...d.etapas].sort((a, b) => a.orden - b.orden).filter((x) => d.items.some((i) => i.etapaId === x.id)) // una etapa sin tratamientos no se muestra
  const cuotas = d.items.filter((i) => i.unidad === 'cuotas' && i.cuotas)
  // Todo descuento baja solo el contado: si algún descuento llega a una línea de cuotas, el total de arriba es el de contado y aquí se dice cuánto paga quien elige cuotas.
  const totalCuotas = calcularPlanEnCuotas(d.etapas, d.items, d.descuentoPlan)
  const enCuotas = cuotas.length > 0 && (totalCuotas.neto.min !== calculo.neto.min || totalCuotas.neto.max !== calculo.neto.max) ? totalCuotas : null
  const descPlan = { min: calculo.etapas.reduce((s, x) => s + x.neto.min, 0), max: calculo.etapas.reduce((s, x) => s + x.neto.max, 0) }
  const quitaPlan: Rango = { min: montoDescuento(descPlan.min, d.descuentoPlan), max: montoDescuento(descPlan.max, d.descuentoPlan) }
  const filaDescuento = (texto: string, r: Rango) => (
    <View style={e.fila} wrap={false}>
      <Text style={[e.nombre, { color: legible }]}>Descuento: {texto}</Text>
      <Text style={[e.monto, { color: legible }]}>{textoDescuento(r)}</Text>
    </View>
  )
  return (
    <Seccion titulo="Qué vamos a hacer" color={color}>
      <Text style={[e.parrafo, e.suave]}>Este es el plan por etapas{op.precios ? ', con lo que cuesta cada parte' : ''}. Lo marcado como opcional lo decide usted. En el dibujo, lo planeado va en azul{dent.hayOpcional ? ' y lo opcional, más claro y punteado' : ''}.{dent.sinDibujoPlan.length > 0 ? ` ${ANILLO}: es un tratamiento sin dibujo.` : ''}{dent.mixta ? ` ${NOTA_REFERENCIA}` : ''}{dent.hayPlan && NOTA_NUMERACION() ? ` ${NOTA_NUMERACION()}` : ''}</Text>
      {dent.hayPlan && <View style={{ marginTop: 10, alignItems: 'center' }} wrap={false}><Dentadura mixta={dent.mixta} den={dent.den} estado={{ diagnostico: dent.diagnostico, plan: dent.plan, sinDibujo: dent.sinDibujoPlan }} ancho={dent.mixta ? 360 : anchoParaAlto(dent.den, 195)} /></View>}
      {dent.invalidasPlan.length > 0 && <Text style={[e.chico, { marginTop: 6 }]}>{notaInvalidas(dent.invalidasPlan)}</Text>}
      {etapas.map((etapa, n) => {
        const t = calculo.etapas.find((x) => x.etapaId === etapa.id)
        const [primero, ...resto] = d.items.filter((i) => i.etapaId === etapa.id)
        if (!t || !primero) return null
        const quita: Rango = { min: t.lineas.min - t.neto.min, max: t.lineas.max - t.neto.max } // solo el descuento de la etapa: los de línea ya salieron en su fila
        const ultima = n === etapas.length - 1
        const final = resto.pop() // la última fila viaja con el subtotal (y en la última etapa, con el total): un total nunca queda solo en una página
        const encabezado = (
          <>
            <Text style={[e.h2, { color: legible, fontSize: 11 }]}>{tituloDeEtapa(etapa.nombre, n + 1)}</Text>
            {sinLinea(etapa.descripcion) && <Text style={[e.suave, { marginBottom: 2 }]}>{etapa.descripcion}</Text>}
          </>
        )
        const cola = (
          <>
            {(m.fases || m.total) && etapa.descuento && (quita.min > 0 || quita.max > 0) && filaDescuento(descuentoTexto(etapa.descuento), quita)}
            {m.fases && (
              <View style={[e.fila, { borderBottomWidth: 0 }]}>
                <Text style={[e.nombre, e.suave]}>Subtotal de la etapa</Text>
                <Text style={[e.monto, { fontWeight: 700 }]}>{rangoTexto(t.neto)}</Text>
              </View>
            )}
            {m.total && ultima && d.descuentoPlan && (quitaPlan.min > 0 || quitaPlan.max > 0) && filaDescuento(`${descuentoTexto(d.descuentoPlan)}, sobre todo el plan`, quitaPlan)}
            {m.total && ultima && (
              <View style={{ marginTop: 16, padding: 14, borderRadius: 6, backgroundColor: colorSuave(color) }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 12, fontWeight: 700, flexShrink: 1, maxWidth: '48%' }}>{rotuloTotal(d.plan.textoTotal, !!enCuotas)}</Text>
                  <Text style={{ fontSize: 16, fontWeight: 700, flexShrink: 0, marginLeft: 10 }}>{rangoTexto(calculo.neto)}</Text>
                </View>
                {calculo.neto.min !== calculo.neto.max && <Text style={[e.chico, { marginTop: 4 }]}>El primer monto no incluye los tratamientos opcionales; el segundo los incluye todos.</Text>}
                {m.items && cuotas.map((i) => (
                  <Text key={i.id} style={{ marginTop: 6 }}>
                    {i.nombre}: prima de {formatearMonto(i.cuotas!.prima)} y {i.cuotas!.meses} mensualidades de {formatearMonto(i.cuotas!.mensualidad)}
                    {enCuotas && `, que suman ${formatearMonto(totalItem(i))}.`}
                  </Text>
                ))}
                {enCuotas && m.items && <Text style={{ marginTop: 6, fontWeight: 700 }}>{textoTotalEnCuotas(cuotas.map((i) => ({ nombre: i.nombre, cuotas: i.cuotas!, opcional: i.opcional })), enCuotas)}</Text>}
                {enCuotas && m.items && <Text style={{ marginTop: 3 }}>{NOTA_DESCUENTOS_EN_CUOTAS}</Text>}
              </View>
            )}
          </>
        )
        // Con un solo tratamiento, la etapa entera (título, fila, subtotal y total) es un bloque que no se parte.
        return final ? (
          <View key={etapa.id} style={{ marginTop: 16 }}>
            <View wrap={false}>{encabezado}<FilaItem item={primero} legible={legible} monto={m.items} fechas={op.fechas} /></View>
            {resto.map((i) => <FilaItem key={i.id} item={i} legible={legible} monto={m.items} fechas={op.fechas} />)}
            <View wrap={false}><FilaItem item={final} legible={legible} monto={m.items} fechas={op.fechas} />{cola}</View>
          </View>
        ) : (
          <View key={etapa.id} style={{ marginTop: 16 }} wrap={false}>{encabezado}<FilaItem item={primero} legible={legible} monto={m.items} fechas={op.fechas} />{cola}</View>
        )
      })}
    </Seccion>
  )
}

function QueEsCadaTratamiento({ d, color }: { d: DatosPresupuesto; color: string }) {
  const vistos = new Set<string>()
  const lista = d.items.filter((i) => sinLinea(i.texto) && !vistos.has(i.nombre) && vistos.add(i.nombre))
  if (lista.length === 0) return null
  return (
    <Seccion titulo="Qué es cada tratamiento" color={color}>
      {lista.map((i) => (
        <View key={i.id} wrap={false} style={e.tarjeta}>
          <Text style={e.h2}>{i.nombre}</Text>
          <Text>{i.texto}</Text>
        </View>
      ))}
    </Seccion>
  )
}

function Condiciones({ d, color, textoOpciones, conPrecios }: { d: DatosPresupuesto; color: string; textoOpciones: Record<string, string>; conPrecios: boolean }) {
  const { profesional, plan, clinica } = d
  const quien = d.encargado ?? d.paciente
  // La nota de fábrica habla del impuesto de Costa Rica: solo sale con colones. Lo que la clínica escribió en Preferencias sale siempre.
  const impuestos = sinLinea(clinica.textoImpuestos) ?? (esColones() ? NOTA_IMPUESTOS : undefined)
  // Solo lo que la clínica cargó en Preferencias: un dato vacío no deja una línea en blanco.
  const contacto = [sinLinea(clinica.telefonos) && `Teléfonos: ${clinica.telefonos}`, sinLinea(clinica.correo) && `Correo: ${clinica.correo}`, sinLinea(clinica.direccion) && `Dirección: ${clinica.direccion}`].filter((l): l is string => !!l)
  const hayContacto = contacto.length > 0
  const frases = frasesDeVigencia(conPrecios, formatearFecha(plan.vencimiento))
  const bloque = (titulo: string, texto: string | undefined) => (texto ? (
    <View wrap={false} style={e.tarjeta}>
      <Text style={e.h2}>{titulo}</Text>
      <Text>{texto}</Text>
    </View>
  ) : null)
  return (
    <Seccion titulo="Condiciones" color={color}>
      {bloque('Vigencia', conPrecios ? textoOpciones['Vigencia del presupuesto'] : frases.vigencia ?? undefined)}
      {conPrecios && bloque('El precio puede cambiar', textoOpciones['El precio puede cambiar'])}
      {conPrecios && bloque('Impuestos', impuestos)}
      <View wrap={false} style={e.tarjeta}>
        <Text style={e.h2}>Cómo aceptar su plan</Text>
        <Text>
          {hayContacto
            ? 'Si está de acuerdo con este plan, puede firmar la aceptación de este documento y entregarla en la clínica, o avisarnos con los datos de abajo para coordinar su primera cita. Si antes quiere resolver una duda, también puede contactarnos por ahí.'
            : 'Si está de acuerdo con este plan, puede firmar la aceptación de este documento y entregarla en la clínica, o avisarle a la clínica para coordinar su primera cita.'}
          {` ${frases.validez}`}
        </Text>
        {hayContacto && (
          <View style={{ marginTop: 6 }}>
            <Text style={{ fontWeight: 700 }}>{clinica.nombre}</Text>
            {contacto.map((l) => <Text key={l}>{l}</Text>)}
          </View>
        )}
      </View>
      <View wrap={false}>
        <Cierre d={d} />
        <View style={{ marginTop: 22 }}>
          <Text style={e.h2}>Profesional responsable</Text>
          <Text>{profesional.nombre}</Text>
          <Text style={e.suave}>{profesional.codigo ? `Código del Colegio de Cirujanos Dentistas: ${profesional.codigo}` : 'Código del Colegio de Cirujanos Dentistas: ________________'}</Text>
          <View style={{ width: 250, marginTop: 30 }}><Text style={e.firma}>Firma del profesional</Text></View>
        </View>
        <View style={{ marginTop: 26, padding: 12, borderWidth: 1, borderColor: LINEA, borderRadius: 6 }}>
          <Text style={e.h2}>Aceptación</Text>
          <Text>Acepto este plan de tratamiento{conPrecios ? ' y su presupuesto' : ''}, y entiendo las condiciones anteriores. {frases.validez}</Text>
          <Text style={{ marginTop: 6 }}>{d.encargado ? 'Encargado del paciente' : 'Paciente'}: <Text style={{ fontWeight: 700 }}>{quien.nombre}</Text>{sinLinea(quien.cedula) ? `    Cédula: ${quien.cedula}` : ''}</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 34 }}>
            <View style={{ width: 300 }}><Text style={e.firma}>Firma</Text></View>
            <View style={{ width: 170 }}><Text style={e.firma}>Fecha</Text></View>
          </View>
        </View>
      </View>
    </Seccion>
  )
}

/** Párrafo fijo del cierre: va ANTES de la firma y del profesional responsable (dentro de Condiciones), para que lo ilustrativo de las imágenes quede dentro de lo firmado. De usted, sin prometer resultados. */
function Cierre({ d }: { d: DatosPresupuesto }) {
  const { clinica } = d
  const contacto = [sinLinea(clinica.telefonos) && `llamar al ${clinica.telefonos}`, sinLinea(clinica.correo) && `escribir a ${clinica.correo}`].filter(Boolean).join(' o ')
  return (
    <View style={{ marginTop: 22, paddingTop: 10, borderTopWidth: 1, borderTopColor: LINEA }}>
      <Text style={{ fontWeight: 700 }}>Antes de firmar</Text>
      <Text style={[e.parrafo, { fontSize: 9 }]}>
        Este plan busca explicarle con claridad cómo está su boca, qué le recomendamos y qué esperamos lograr. Las imágenes son ilustrativas: muestran de forma general cada condición y cada tratamiento, y pueden no representar con exactitud su caso ni el resultado final, que depende de cada persona.
        {` Si tiene cualquier duda, comuníquese con ${clinica.nombre}${contacto ? `: puede ${contacto}` : ''}. Gracias por confiarnos su atención.`}
      </Text>
    </View>
  )
}

/** La página de fotos del paciente: el formato elegido decide cuántas fotos hay y cómo se acomodan. Una casilla sin foto queda en blanco (no se imprime un cuadro vacío). */
function PaginaFotos({ d, fotos, color }: { d: DatosPresupuesto; fotos: FotosDocumento; color: string }) {
  const formato = formatoDe(fotos.formato)! // solo se dibuja con formato (hayPaginaDeFotos)
  const caja = (n: number, w: number, h: number) => {
    const c = fotos.casillas[n]
    const leyenda = c ? (c.descripcion ?? formato.casillas[n].leyenda) : null
    return (
      <View key={n} style={{ width: w }} wrap={false}>
        <View style={{ width: w, height: h, backgroundColor: c ? '#F2F4F6' : undefined }}>{c && <Image src={c.dato} style={{ width: w, height: h, objectFit: 'contain' }} />}</View>
        {leyenda && <Text style={[e.chico, { marginTop: 3 }]}>{leyenda}</Text>}
      </View>
    )
  }
  const fila = (ns: number[], w: number, h: number, hueco: number) => (
    <View key={ns[0]} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: hueco }} wrap={false}>{ns.map((n) => caja(n, w, h))}</View>
  )
  // Cada formato se arma solo cuando se elige: armarlos todos tocaría casillas que el formato elegido no tiene (fotos guardadas de otro formato).
  const filas = {
    tres_columna: () => [fila([0], ANCHO, 170, 12), fila([1], ANCHO, 170, 12), fila([2], ANCHO, 170, 12)],
    seis_dos_columnas: () => [fila([0, 1], 253, 150, 12), fila([2, 3], 253, 150, 12), fila([4, 5], 253, 150, 12)],
    juego_clinico: () => [fila([0, 1, 2], 166, 190, 12), fila([3, 4], 253, 140, 12), fila([5, 6], 253, 120, 12)],
    diseno_sonrisa: () => [fila([0, 1], 253, 220, 12), fila([2, 3], 253, 140, 12)],
  }[formato.id]()
  return (
    <Page size={hojaDe(d).size} style={[e.pagina, { paddingHorizontal: hojaDe(d).margen }]}>
      <View fixed style={[e.banda, { backgroundColor: color }]} />
      {pie(d)}
      <Seccion titulo={fotos.titulo} color={color}>
        {filas}
        {'nota' in formato && <Text style={[e.chico, { marginTop: 12 }]}>{formato.nota}</Text>}
      </Seccion>
    </Page>
  )
}

export function Presupuesto({ datos: d }: { datos: DatosPresupuesto }) {
  const rep = reporteDe(d)
  const op = rep.opciones
  const base = rep.color ?? d.clinica.color // el color de este plan, o el de la clínica si el plan no eligió uno
  const color = colorClinica(base)
  const legible = colorLegible(base)
  const calculo = calcularPlan(d.etapas, d.items, d.descuentoPlan)
  const cuotas = d.items.filter((i) => i.unidad === 'cuotas' && i.cuotas)
  const dent = armarDentaduras(d)

  const detalleIncluye = cuotas.filter((i) => sinLinea(i.nota)).map((i) => `${cuotas.length > 1 ? `${i.nombre}, ` : ''}${i.nota!.trim().replace(/[.\s]+$/, '')}`).join('; ')

  // Los anexos que la clínica eligió para este envío; uno sin texto (o de pago sin opciones) no sale. La sección Condiciones toma sus dos textos del anexo de pago de la clínica
  // aunque ese anexo no vaya, y de fábrica si ya no existe o los borró de ahí.
  const vencimiento = formatearFecha(d.plan.vencimiento)
  const textoPago = d.anexos.find((a) => a.clave === 'opciones-pago')?.texto ?? FABRICA['opciones-pago']
  const condiciones = Object.fromEntries(CONDICIONES.map((n) => [n, textoDeCondicion(n, textoPago, FABRICA['opciones-pago'], vencimiento)]))
  const datosAnexo = {
    clinica_nombre: d.clinica.nombre, clinica_direccion: d.clinica.direccion, clinica_telefonos: d.clinica.telefonos, clinica_correo: d.clinica.correo,
    paciente_nombre: d.paciente.nombre, paciente_cedula: d.paciente.cedula, encargado_nombre: d.encargado?.nombre, encargado_cedula: d.encargado?.cedula,
    fecha: formatearFecha(d.plan.fecha),
    tratamiento_nombre: d.items.filter((i) => i.unidad === 'cuotas').map((i) => i.nombre).join(', ') || d.plan.nombre,
    profesional_nombre: d.profesional.nombre, profesional_codigo: d.profesional.codigo,
    // Sin precios, monto_total va en null: armarAnexo quita la línea que lo nombra (nunca un monto, nunca una línea en blanco).
    monto_total: montosVisibles(op).anexos ? rangoTexto(calculo.neto) : null, fecha_vencimiento: vencimiento,
  }
  type PaginaAnexo = { id: string; titulo: string; bloquesPago: { titulo: string; texto: string }[] | null; nodos: Nodo[] | null; imagenes: AnexoDocumento['imagenes'] }
  const paginasAnexos = d.anexos.filter((a) => a.elegido).flatMap((a): PaginaAnexo[] => {
    // Las opciones de pago hablan solo de montos (contado, prima, mensualidades): sin precios el anexo no sale.
    if (a.clave === 'opciones-pago') {
      if (!montosVisibles(op).anexos) return []
      // `detalle` solo se llena con la nota de la línea de cuotas: el bloque "Qué incluye cada pago" no sale si el plan no la trae.
      const bloquesPago = armarOpcionesDePago(a.texto, {
        fechaVencimiento: vencimiento, montoTotal: rangoTexto(calculo.neto), detalle: detalleIncluye,
        cuotas: cuotas.map((i) => ({ nombre: i.nombre, prima: formatearMonto(i.cuotas!.prima), meses: String(i.cuotas!.meses), mensualidad: formatearMonto(i.cuotas!.mensualidad), total: formatearMonto(totalItem(i)) })),
      })
      return bloquesPago.length > 0 ? [{ id: a.id, titulo: a.titulo, bloquesPago, nodos: null, imagenes: undefined }] : []
    }
    const tipo = a.clave ? TIPO_DE_TRATAMIENTO_DEL_DOCUMENTO[a.clave] : undefined
    const delTipo = tipo ? [...new Set(d.items.filter((i) => claveDeTratamiento(i) === tipo).map((i) => i.nombre))].join(', ') : undefined
    // El texto guardado es el documento del editor (JSON) o el markdown de antes: armarDocumento lee los dos y devuelve lo que sale en el papel (sin notas internas, con los datos llenos).
    const nodos = armarDocumento(a.texto, tipo ? { ...datosAnexo, tratamiento_nombre: delTipo || null } : datosAnexo, !!d.encargado, d.clinica.id)
    return nodos.length > 0 ? [{ id: a.id, titulo: a.titulo, bloquesPago: null, nodos, imagenes: a.imagenes }] : []
  })

  const haySituacion = d.hallazgos.length > 0 || (d.ortodoncia?.hallazgos.length ?? 0) > 0
  return (
    <Document title={`${d.plan.nombre}, ${d.paciente.nombre}`} author={d.clinica.nombre} subject="Plan de tratamiento y presupuesto" language="es">
      <Portada d={d} color={color} legible={legible} dent={dent} conRueda={op.rueda} conPrecios={op.precios} />
      {hayPaginaDeFotos(rep.fotos) && <PaginaFotos d={d} fotos={rep.fotos} color={color} />}
      {dent.hayDiagnostico && op.tres_dentaduras ? (
        <Page size={hojaDe(d).size} style={[e.pagina, { paddingHorizontal: hojaDe(d).margen }]}>
          <View fixed style={[e.banda, { backgroundColor: color }]} />
          {pie(d)}
          <TresDentaduras dent={dent} color={color} />
        </Page>
      ) : null}
      <Page size={hojaDe(d).size} style={[e.pagina, { paddingHorizontal: hojaDe(d).margen }]}>
        <View fixed style={[e.banda, { backgroundColor: color }]} />
        {pie(d)}
        {haySituacion && op.diagnostico && <SituacionHoy d={d} color={color} legible={legible} dent={dent} />}
        {op.diagnostico && <QueTieneExplicado d={d} color={color} />}
        <QueVamosAHacer d={d} color={color} legible={legible} dent={dent} op={op} />
        {op.descripciones && <QueEsCadaTratamiento d={d} color={color} />}
        <Condiciones d={d} color={color} textoOpciones={condiciones} conPrecios={op.precios} />
      </Page>
      {paginasAnexos.map((p) => (
        <Page key={p.id} size={hojaDe(d).size} style={[e.pagina, { paddingHorizontal: hojaDe(d).margen }]}>
          <View fixed style={[e.banda, { backgroundColor: color }]} />
          {p.bloquesPago ? (
            <>
              <Text style={[e.kicker, { color: legible }]}>Anexo</Text>
              <Text style={e.h1}>{p.titulo}</Text>
              {p.bloquesPago.map((b) => (
                <View key={b.titulo} wrap={false} style={e.tarjeta}>
                  <Text style={e.h2}>{b.titulo}</Text>
                  <Text>{b.texto}</Text>
                </View>
              ))}
            </>
          ) : (
            <>
              {/* Un texto con su propio título (como el consentimiento) lo trae él; uno sin título lleva el nombre del anexo. */}
              {!p.nodos!.some((n) => n.type === 'heading' && n.attrs?.level === 1) && <><Text style={[e.kicker, { color: legible }]}>Anexo</Text><Text style={[e.h1, { color: legible }]}>{p.titulo}</Text></>}
              <ArbolPdf nodos={p.nodos!} color={legible} imagenes={p.imagenes} />
            </>
          )}
          {pie(d)}
        </Page>
      ))}
    </Document>
  )
}
