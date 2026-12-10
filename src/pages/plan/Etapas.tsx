import { useEffect, useRef, useState, type PointerEvent as PuntoReact, type ReactNode } from 'react'
import { formatearMonto, rangoTexto } from '../../lib/montos'
import { etiquetaDientes } from '../../lib/diagnostico'
import { netoItem, totalItem, type Descuento, type Rango } from '../../lib/totales'
import { nombreDeEtapa } from '../../lib/etapasOrden'
import { diaDeFecha } from '../../lib/fechaYTotal'
import { CampoGuardado, MontoEditable, tarjeta } from '../../ui'
import { Icono } from '../../iconos'
import { DescuentoEditor } from './DescuentoEditor'
import { SelectorDientes } from './SelectorDientes'
import type { Dentaduras } from '../../dentadura/vista'
import { avisoCantidad } from '../../lib/dientesLinea'
import { avisoDescuentoMayor } from './descuento'
import { descuentoDe, itemParaCalculo, type EtapaFila, type ItemFila } from './tipos'

type Situacion = Pick<Dentaduras, 'diagnostico' | 'sinDibujoDiagnostico' | 'detalleDx'>
const numero = (n: number) => String(n)
/** Botón redondo de 44 px con un ícono de línea (flechas, abrir y cerrar). */
const botonIcono = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-secundario transition-colors hover:bg-texto/[0.06] hover:text-texto disabled:opacity-30 disabled:hover:bg-transparent'
const textoConteo = (n: number) => `${n} tratamiento${n === 1 ? '' : 's'}`
const UNIDAD_TEXTO = { unidad: 'por servicio', diente: 'por diente', arcada: 'por arcada', cuotas: 'en cuotas' } as const

/** Qué se arrastra y dónde se suelta (arrastre nativo en escritorio; en celular se usan los botones subir y bajar). */
export type Arrastre = { iniciar: (id: string) => void; hay: () => boolean; soltar: (etapaId: string, antesDe: string | null) => void; terminar: () => void }

/** Lo que la tarjeta de una etapa necesita para moverse entera: botones (teclado y lector de pantalla) y asa de arrastre (puntero y dedo). */
export type MoverEtapa = {
  total: number
  puedeSubir: boolean
  puedeBajar: boolean
  subir: () => void
  bajar: () => void
  empezarArrastre: (e: PuntoReact) => void
  arrastrando: boolean
  /** Dónde caería la etapa que se arrastra, respecto a esta tarjeta (la marca azul). */
  marca: 'antes' | 'despues' | null
}

export type AccionesItem = {
  /** `silencioso`: el que llama avisa por su cuenta (la cola de dientes avisa solo el resultado final). */
  cambiar: (id: string, cambios: Partial<ItemFila>, silencioso?: boolean) => Promise<boolean>
  /** Fija el precio total de una línea de cuotas y reparte prima y mensualidad con los valores de la clínica. */
  repartir: (id: string, total: number) => Promise<boolean>
  quitar: (id: string) => void
  mover: (id: string, delta: -1 | 1) => void
  /** Alerta de tarifa mínima de este ítem (Bloque 3.3). */
  alerta?: string
  /** Precio del catálogo de esta línea (null en una línea libre): para preguntar si el precio escrito es desproporcionado. */
  precioCatalogo?: number | null
  /** Combinaciones raras que el dibujo muestra tal cual (avisos suaves, no bloquean). */
  avisos?: string[]
}

/** La fecha en que se haría el tratamiento. Una fecha escrita a medias llega vacía al campo y se confundiría con "borrarla": en ese caso no se guarda, se deja la anterior y se avisa. */
function FechaRealizacion({ valor, onGuardar }: { valor: string | null; onGuardar: (f: string | null) => Promise<boolean> }) {
  const [incompleta, setIncompleta] = useState(false)
  return (
    <div
      onBlurCapture={(e) => {
        const entrada = e.target as HTMLInputElement
        const mala = !!entrada.validity?.badInput
        setIncompleta(mala)
        if (mala) e.stopPropagation() // no llega al campo que guarda: la fecha anterior se queda
      }}
      onChangeCapture={() => setIncompleta(false)}>
      <CampoGuardado etiqueta="Fecha de realización (opcional, sale en el documento)" tipo="date" valor={valor}
        validar={(t) => (diaDeFecha(t) ? null : 'Escriba una fecha que exista.')} onGuardar={onGuardar} />
      {incompleta && <p role="alert" className="mt-1.5 text-sm text-alerta">Complete la fecha o bórrela. Mientras tanto se queda la fecha anterior.</p>}
    </div>
  )
}

function FilaItem({ item, acciones, arrastre, puedeSubir, puedeBajar, situacion, soloLectura }: { item: ItemFila; acciones: AccionesItem; arrastre: Arrastre; puedeSubir: boolean; puedeBajar: boolean; situacion?: Situacion; soloLectura: boolean }) {
  const [detalle, setDetalle] = useState(false) // lo que se mira va en la línea; el resto (dientes, fecha, nota, descuento, mover, quitar) vive en el detalle
  const cuotas = item.unidad === 'cuotas'
  const conDescuento = descuentoDe(item)
  const total = netoItem(itemParaCalculo(item)) // con el descuento de la línea; en cuotas, el precio de contado
  const avisoDeCantidad = avisoCantidad(item.unidad, item.cantidad, item.dientes.length)
  const avisoDeDescuento = avisoDescuentoMayor(conDescuento, totalItem(itemParaCalculo(item)))
  const nAvisos = (avisoDeCantidad ? 1 : 0) + (acciones.avisos?.length ?? 0)
  const resumen = [UNIDAD_TEXTO[item.unidad], item.dientes.length > 0 && etiquetaDientes(item.dientes)].filter(Boolean).join(' · ')
  // Un cero de más es el error de tipeo más caro: si el precio pasa de 10 veces el del catálogo, se pregunta antes de guardar.
  const cat = acciones.precioCatalogo
  const confirmarPrecio = (n: number) => !cat || n <= 10 * cat || window.confirm(`Este precio es más de 10 veces el de Tratamientos (${formatearMonto(cat)}). ¿Guardarlo igual?`)
  const campo = (rotulo: string, hijo: ReactNode) => <div className="flex flex-col items-end gap-0.5"><span className="text-xs text-secundario">{rotulo}</span>{hijo}</div>
  // Rótulo que solo se ve en celular: en pantalla ancha lo da la fila de títulos de la etapa.
  // «Precio total» (cuotas) y «Precio de contado» no coinciden con los títulos de columna: su rótulo se ve también en pantalla ancha, para no leerlos como «Precio» o «Total».
  const celda = (rotulo: string, hijo: ReactNode, clase = '') => <div className={`flex min-w-0 flex-col ${clase}`}><span className={`mb-0.5 text-xs text-terciario ${ROTULOS_DE_COLUMNA.includes(rotulo) ? '@2xl:hidden' : ''}`}>{rotulo}</span>{hijo}</div>
  const idDetalle = `detalle-${item.id}`
  return (
    <li id={`item-${item.id}`} className="border-t border-linea first:border-t-0"
      onDragOver={(e) => { if (arrastre.hay()) e.preventDefault() }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); arrastre.soltar(item.etapa_id, item.id) }}>
      <div className="grid grid-cols-[minmax(0,1fr)_44px] items-center gap-x-2 gap-y-1 px-2 py-2 @2xl:grid-cols-[28px_minmax(0,1fr)_72px_124px_116px_44px] @2xl:px-3">
        <fieldset disabled={soloLectura} className="contents">
          <span draggable={!soloLectura} aria-hidden="true" title="Arrastre para cambiar el orden" className="hidden cursor-grab select-none place-items-center text-terciario @2xl:grid"
            onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', item.id); const fila = e.currentTarget.closest('li'); if (fila) e.dataTransfer.setDragImage(fila, 0, 0); arrastre.iniciar(item.id) }}
            onDragEnd={arrastre.terminar}><Icono nombre="asa" className="size-[18px]" /></span>
          <div className="min-w-0 py-1">
            <p className="break-words font-semibold">{item.nombre}{item.opcional && <span className="ml-2 align-middle text-xs font-semibold text-terciario">Opcional</span>}</p>
            <p className="text-[13px] leading-[18px] text-terciario">{resumen}</p>
            {acciones.alerta && <p role="alert" className="mt-1 text-sm text-alerta">{acciones.alerta}</p>}
            {avisoDeDescuento && <p role="alert" className="mt-1 text-sm text-alerta">{avisoDeDescuento}</p>}
            {nAvisos > 0 && <p role="status" className="mt-1 flex items-center gap-1.5 text-[13px] leading-[18px] text-aviso"><span className="punto" aria-hidden="true" />{nAvisos === 1 ? 'Hay un aviso' : `Hay ${nAvisos} avisos`} en el detalle</p>}
          </div>
          <div className="col-span-2 flex items-end gap-2 @max-2xl:order-last @2xl:contents">
            {cuotas ? (
              <>
                <span aria-hidden="true" className="hidden @2xl:block" />
                {celda('Precio total', <MontoEditable pozo etiqueta={`Precio total de ${item.nombre}`} valor={totalItem(itemParaCalculo(item))} ancho="w-full" minimo={1} onGuardar={(n) => acciones.repartir(item.id, n)} />, 'flex-[1.4] @2xl:flex-none')}
              </>
            ) : (
              <>
                {celda('Cantidad', <MontoEditable pozo etiqueta={`Cantidad de ${item.nombre}`} valor={item.cantidad} formato={numero} minimo={1} ancho="w-full" onGuardar={(n) => acciones.cambiar(item.id, { cantidad: n })} />, 'flex-1 @2xl:flex-none')}
                {celda('Precio', <MontoEditable pozo etiqueta={`Precio de ${item.nombre}`} valor={item.precio} ancho="w-full" confirmar={confirmarPrecio} onGuardar={(n) => acciones.cambiar(item.id, { precio: n })} />, 'flex-[1.4] @2xl:flex-none')}
              </>
            )}
            {celda(cuotas && conDescuento ? 'Precio de contado' : 'Total', <p title={cuotas && conDescuento ? 'Precio de contado, con el descuento de la línea' : undefined} className="num flex h-11 items-center justify-end pr-1 font-semibold">{formatearMonto(total)}</p>, 'flex-[1.2] @2xl:flex-none')}
          </div>
        </fieldset>
        {/* Fuera del fieldset: en un plan enviado el detalle se sigue pudiendo abrir para leerlo. */}
        <button type="button" aria-expanded={detalle} aria-controls={idDetalle} data-detalle={item.id} aria-label={`Detalle de ${item.nombre}`} onClick={() => setDetalle((d) => !d)} className={botonIcono}>
          <Icono nombre="abajo" className={`size-[18px] transition-transform ${detalle ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {/* Oculto, no desmontado: lo escrito sin guardar y los dientes elegidos se conservan al cerrar. */}
      <div id={idDetalle} className={`${detalle ? 'flex' : 'hidden'} mx-2 mb-3 flex-col gap-4 rounded-[14px] bg-fondo p-4 @2xl:mx-3`}>
        <fieldset disabled={soloLectura} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          {avisoDeCantidad && (
            <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-aviso-fondo px-3 py-2 text-sm text-aviso">
              <span className="min-w-0 flex-1 basis-48">{avisoDeCantidad}. El total no cambia solo.</span>
              {item.dientes.length > 0 && <button type="button" className="h-10 rounded-full border border-aviso/40 bg-white px-4 font-medium" onClick={() => acciones.cambiar(item.id, { cantidad: item.dientes.length })}>Igualar la cantidad a {item.dientes.length}</button>}
            </p>
          )}
          {acciones.avisos?.map((a) => <p key={a} role="status" className="rounded-[10px] bg-aviso-fondo px-3 py-2 text-sm text-aviso">{a}</p>)}
          {cuotas && (
            <div className="flex flex-wrap items-end gap-3">
              {campo('Prima', <MontoEditable etiqueta={`Prima de ${item.nombre}`} valor={item.prima ?? 0} ancho="w-32" onGuardar={(n) => acciones.cambiar(item.id, { prima: n })} />)}
              {campo('Mensualidad', <MontoEditable etiqueta={`Mensualidad de ${item.nombre}`} valor={item.mensualidad ?? 0} ancho="w-32" onGuardar={(n) => acciones.cambiar(item.id, { mensualidad: n })} />)}
              {campo('Meses', <MontoEditable etiqueta={`Meses de ${item.nombre}`} valor={item.meses ?? 1} formato={numero} minimo={1} ancho="w-20" onGuardar={(n) => acciones.cambiar(item.id, { meses: n })} />)}
            </div>
          )}
          <SelectorDientes nombre={item.nombre} unidad={item.unidad} cantidad={item.cantidad} dientes={item.dientes} onCambiar={(c) => acciones.cambiar(item.id, c, true)} situacion={situacion} />
          <div className="grid gap-3 @xl:grid-cols-2">
            <FechaRealizacion valor={item.fecha_realizacion ?? null} onGuardar={(f) => acciones.cambiar(item.id, { fecha_realizacion: f })} />
            <CampoGuardado etiqueta="Nota para el paciente (sale en el PDF junto a esta línea)" valor={item.nota} placeholder="Ej.: incluye 24 controles mensuales"
              validar={(t) => (t.length > 200 ? 'La nota no puede pasar de 200 letras.' : null)} onGuardar={(nota) => acciones.cambiar(item.id, { nota })} />
          </div>
          {cuotas && conDescuento && <p className="text-sm text-secundario">En una línea en cuotas el descuento solo baja el precio de contado: la prima y las mensualidades no cambian.</p>}
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 [&_[role=group]]:basis-full">
            <label className="flex min-h-11 items-center gap-2.5 pr-3 text-sm"><input type="checkbox" className="size-[18px] accent-accion" checked={item.opcional} onChange={(e) => acciones.cambiar(item.id, { opcional: e.target.checked })} />Opcional</label>
            <DescuentoEditor etiqueta="Descuento de esta línea" descuento={conDescuento} tope={totalItem(itemParaCalculo(item))}
              onGuardar={(d) => acciones.cambiar(item.id, { descuento_nombre: d?.nombre ?? null, descuento_tipo: d?.tipo ?? null, descuento_valor: d?.valor ?? null })} />
            <button type="button" aria-label={`Subir ${item.nombre}`} disabled={!puedeSubir} onClick={() => acciones.mover(item.id, -1)} className={botonIcono}><Icono nombre="arriba" className="size-[18px]" /></button>
            <button type="button" aria-label={`Bajar ${item.nombre}`} disabled={!puedeBajar} onClick={() => acciones.mover(item.id, 1)} className={botonIcono}><Icono nombre="abajo" className="size-[18px]" /></button>
            <span className="flex-1" />
            <button type="button" aria-label={`Quitar ${item.nombre}`} onClick={() => acciones.quitar(item.id)} className="quitar inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-secundario transition-colors disabled:opacity-30"><Icono nombre="basurero" className="size-[18px]" />Quitar</button>
          </div>
        </fieldset>
      </div>
    </li>
  )
}

const ROTULOS_DE_COLUMNA = ['Cantidad', 'Precio', 'Total']

export function EtapaTarjeta({ etapa, numero: n, items, subtotal, bruto, primeraEnPlan, ultimaEnPlan, acciones, alertas, avisos, precios, arrastre, cambiarEtapa, quitarEtapa, situacion, mover, abierta, alAlternar, alPasarArrastrando, soloLectura }: {
  /** Lo diagnosticado hoy: se dibuja de fondo en el selector de dientes de cada línea. */
  situacion?: Situacion
  etapa: EtapaFila
  numero: number
  items: ItemFila[]
  subtotal: Rango
  bruto: Rango
  primeraEnPlan: boolean
  ultimaEnPlan: boolean
  acciones: AccionesItem
  alertas: Map<string, string>
  avisos: Map<string, string[]>
  /** Precio de catálogo por id de tratamiento. */
  precios: Map<string, number>
  arrastre: Arrastre
  cambiarEtapa: (id: string, cambios: Partial<EtapaFila>) => Promise<boolean>
  quitarEtapa: (e: EtapaFila) => void
  /** Solo cuando el plan tiene más de una etapa y se puede editar. */
  mover?: MoverEtapa
  /** Se ve el cuerpo (las líneas). Una sola etapa abierta a la vez: lo decide la pantalla. */
  abierta: boolean
  alAlternar: () => void
  /** Se arrastra una línea por encima de esta etapa plegada: la pantalla la abre un momento, para poder soltarla adentro. */
  alPasarArrastrando: () => void
  /** Plan enviado: nada se edita, pero las etapas y los detalles se siguen abriendo para leerlos. */
  soloLectura: boolean
}) {
  const guardarDescuento = (d: Descuento) =>
    cambiarEtapa(etapa.id, { descuento_nombre: d?.nombre ?? null, descuento_tipo: d?.tipo ?? null, descuento_valor: d?.valor ?? null })
  const nombre = nombreDeEtapa(etapa.nombre, n)
  const idCuerpo = `etapa-${etapa.id}-cuerpo`
  // Arrastrar una línea sobre la cabecera de una etapa plegada la abre tras una pausa corta (no al pasar de largo).
  const espera = useRef<number | undefined>(undefined)
  const dejarDeEsperar = () => { window.clearTimeout(espera.current); espera.current = undefined }
  useEffect(() => dejarDeEsperar, [])
  const conteo = textoConteo(items.length)
  return (
    <section aria-label={`Etapa ${n}`} data-etapa={etapa.id}
      className={`${tarjeta} @container relative overflow-hidden ${mover?.arrastrando ? 'z-10 shadow-[0_12px_32px_rgba(0,0,0,0.22)] ring-2 ring-accion' : ''} ${mover?.marca === 'antes' ? 'shadow-[0_-6px_0_0_#0F766E]' : mover?.marca === 'despues' ? 'shadow-[0_6px_0_0_#0F766E]' : ''}`}>
      {/* Ancho: asa | nombre | descripción | flechas | abrir, en un renglón. Angosto: nombre y flechas arriba, la descripción debajo y el botón de abrir al pie (posiciones explícitas). */}
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 px-2 py-1.5 @2xl:grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] @2xl:px-3"
        onDragOver={(e) => {
          if (!arrastre.hay()) return
          e.preventDefault()
          if (!abierta && espera.current === undefined) espera.current = window.setTimeout(() => { espera.current = undefined; if (arrastre.hay()) alPasarArrastrando() }, 450)
        }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dejarDeEsperar() }}
        onDrop={(e) => { e.preventDefault(); dejarDeEsperar(); arrastre.soltar(etapa.id, null) }}>
        <fieldset disabled={soloLectura} className="contents">
          {/* El asa solo es para puntero y dedo: quien usa teclado o lector de pantalla tiene los botones de al lado. */}
          {mover
            ? <span aria-hidden="true" title="Arrastre para mover toda la etapa" onPointerDown={mover.empezarArrastre} className="grid size-11 shrink-0 cursor-grab touch-none select-none place-items-center rounded-full text-terciario hover:bg-texto/[0.06] active:cursor-grabbing @max-2xl:col-start-1 @max-2xl:row-start-1"><Icono nombre="asa" className="size-[18px]" /></span>
            : <span aria-hidden="true" className="w-2 @max-2xl:col-start-1 @max-2xl:row-start-1" />}
          <div className="flex min-w-0 flex-col @max-2xl:col-start-2 @max-2xl:row-start-1">
            <span className="whitespace-nowrap px-2 pt-1 text-xs font-medium leading-4 text-terciario">Etapa {n}{mover ? ` de ${mover.total}` : ''}</span>
            <CampoGuardado etiqueta={`Nombre de la etapa ${n}`} requerido valor={nombre} onGuardar={(v) => cambiarEtapa(etapa.id, { nombre: v ?? etapa.nombre })}
              enLinea={{ entrada: 'text-[17px] font-semibold leading-[22px] tracking-[-0.006em]', autoAncho: true }} />
          </div>
          <CampoGuardado etiqueta="Descripción (la lee el paciente)" valor={etapa.descripcion} placeholder="Descripción para el paciente" onGuardar={(v) => cambiarEtapa(etapa.id, { descripcion: v })}
            enLinea={{ entrada: 'w-full text-[15px] text-terciario placeholder:text-terciario/70 focus:text-texto', raiz: '@max-2xl:col-span-3 @max-2xl:row-start-2 @2xl:pt-4' }} />
          {mover ? (
            <div className="flex items-center @max-2xl:col-start-3 @max-2xl:row-start-1">
              <button type="button" data-mover-etapa={`${etapa.id}:sube`} aria-label={`Subir la etapa ${n}, ${nombre}`} disabled={!mover.puedeSubir} onClick={mover.subir} className={botonIcono}><Icono nombre="arriba" className="size-[18px]" /></button>
              <button type="button" data-mover-etapa={`${etapa.id}:baja`} aria-label={`Bajar la etapa ${n}, ${nombre}`} disabled={!mover.puedeBajar} onClick={mover.bajar} className={botonIcono}><Icono nombre="abajo" className="size-[18px]" /></button>
            </div>
          ) : <span aria-hidden="true" className="hidden @2xl:block" />}
        </fieldset>
        <button type="button" aria-expanded={abierta} aria-controls={idCuerpo} aria-label={`${abierta ? 'Cerrar' : 'Abrir'} la etapa ${n}, ${nombre}: ${conteo}, subtotal ${rangoTexto(subtotal)}`} onClick={alAlternar}
          className="flex min-h-11 items-center justify-between gap-3 rounded-[12px] px-3 transition-colors hover:bg-texto/[0.04] @max-2xl:col-span-3 @max-2xl:row-start-3">
          <span className="num text-[13px] leading-[18px] text-terciario">{conteo}</span>
          <span className="num text-[17px] font-semibold leading-[22px]">{rangoTexto(subtotal)}</span>
          <Icono nombre="abajo" className={`size-[18px] shrink-0 text-secundario transition-transform ${abierta ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {/* Oculto, no desmontado: un guardado que falló conserva lo escrito aunque la etapa se pliegue. */}
      <div id={idCuerpo} className={abierta ? '' : 'hidden'}>
        <div aria-hidden="true" className="hidden grid-cols-[28px_minmax(0,1fr)_72px_124px_116px_44px] gap-x-2 border-t border-linea px-3 pt-2 text-xs font-medium text-terciario @2xl:grid">
          <span /><span /><span className="text-center">Cantidad</span><span className="pr-3 text-right">Precio</span><span className="pr-1 text-right">Total</span><span />
        </div>
        <ul className="border-t border-linea @2xl:border-t-0" onDragOver={(e) => { if (arrastre.hay()) e.preventDefault() }} onDrop={(e) => { e.preventDefault(); arrastre.soltar(etapa.id, null) }}>
          {items.length === 0 && <li className="px-4 py-5 text-secundario">Esta etapa todavía no tiene tratamientos. Búsquelos arriba y elíjala en "Agregar a".</li>}
          {items.map((it, i) => (
            <FilaItem key={it.id} item={it} arrastre={arrastre} situacion={situacion} soloLectura={soloLectura} acciones={{ ...acciones, alerta: alertas.get(it.id), avisos: avisos.get(it.id), precioCatalogo: it.tratamiento_id ? precios.get(it.tratamiento_id) ?? null : null }}
              puedeSubir={i > 0 || !primeraEnPlan} puedeBajar={i < items.length - 1 || !ultimaEnPlan} />
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-linea px-2 py-1.5 @2xl:px-3 [&_[role=group]]:basis-full [&_[role=group]]:px-2 [&_[role=group]]:py-2">
          <fieldset disabled={soloLectura} className="contents">
            <DescuentoEditor etiqueta="Descuento de esta etapa" descuento={descuentoDe(etapa)} onGuardar={guardarDescuento} tope={items.reduce((s, i) => s + netoItem(itemParaCalculo(i)), 0)} />
            <button type="button" className="quitar inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-secundario transition-colors disabled:opacity-30" onClick={() => quitarEtapa(etapa)}><Icono nombre="basurero" className="size-[18px]" />Quitar etapa</button>
          </fieldset>
          <p className="num ml-auto pr-1 text-right">
            <span className="text-sm text-secundario">Subtotal{subtotal.min !== bruto.min || subtotal.max !== bruto.max ? ' con descuento' : ''} </span>
            <span className="text-[17px] font-semibold">{rangoTexto(subtotal)}</span>
          </p>
        </div>
      </div>
    </section>
  )
}
