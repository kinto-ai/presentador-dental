import type { ReactNode } from 'react'
import { formatearMonto, rangoTexto, textoDescuento } from '../../lib/montos'
import { netoItem, NOTA_DESCUENTOS_EN_CUOTAS, textoTotalEnCuotas, totalItem, type Descuento, type Rango, type TotalEtapa } from '../../lib/totales'
import { nombreDeEtapa } from '../../lib/etapasOrden'
import { MAX_TEXTO_TOTAL, rotuloTotal } from '../../lib/fechaYTotal'
import { CampoGuardado } from '../../ui'
import { DescuentoEditor } from './DescuentoEditor'
import { itemParaCalculo, type EtapaFila, type ItemFila } from './tipos'

/** `contado`: el precio de contado cuando la línea tiene descuento propio (la prima y las mensualidades no cambian); si no, null. */
export type Cuotas = { nombre: string; prima: number; mensualidad: number; meses: number; opcional: boolean; contado: number | null }

/** Las cuotas de los tratamientos de ortodoncia del plan, para escribir "prima y N cuotas" junto al total. */
export function cuotasDelPlan(items: ItemFila[]): Cuotas[] {
  return items.flatMap((i) => {
    const it = itemParaCalculo(i)
    return it.cuotas ? [{ nombre: i.nombre, ...it.cuotas, opcional: i.opcional, contado: netoItem(it) < totalItem(it) ? netoItem(it) : null }] : []
  })
}

/**
 * Resumen en vidrio grueso a la derecha (debajo de las etapas en celular y tableta): el total primero y grande, las cuotas, el desglose por etapa,
 * los ajustes ocasionales (descuento del plan y texto del total) y, fija al pie, la acción principal.
 * `esquina` es una acción de texto que sube a la esquina («Guardar como plantilla»), `lista` la lista plegable del plan y `children` lo que sigue (alertas de tarifa mínima, aprobación).
 */
export function Resumen({ etapas, totales, bruto, neto, enCuotas, descuentoPlan, onGuardarDescuentoPlan, textoTotal, onGuardarTextoTotal, cuotas, bloqueado, esquina, lista, children }: {
  etapas: EtapaFila[]
  totales: TotalEtapa[]
  bruto: Rango
  neto: Rango
  /** El total si las líneas de cuotas se pagan en cuotas (calcularPlanEnCuotas): solo se muestra cuando difiere del de contado, o sea cuando algún descuento llega a una línea de cuotas. */
  enCuotas: { neto: Rango; resto: Rango }
  descuentoPlan: Descuento
  onGuardarDescuentoPlan: (d: Descuento) => Promise<boolean>
  /** El rótulo que la clínica le puso al total (null = "Total"). Solo cambia la palabra: el monto sale siempre de los cálculos. */
  textoTotal: string | null
  onGuardarTextoTotal: (t: string | null) => Promise<boolean>
  cuotas: Cuotas[]
  /** Plan ya enviado: el descuento no se edita. */
  bloqueado: boolean
  esquina?: ReactNode
  lista?: ReactNode
  children?: ReactNode
}) {
  const ordenadas = [...etapas].sort((a, b) => a.orden - b.orden)
  const descuentos = bruto.min - neto.min
  const descuentoMax = bruto.max - neto.max
  const cuotasDifieren = cuotas.length > 0 && (enCuotas.neto.min !== neto.min || enCuotas.neto.max !== neto.max)
  const rango = neto.min !== neto.max
  const seccion = 'border-t border-linea px-7'
  return (
    <aside id="resumen" aria-label="Resumen del plan" className="vidrio-menu flex flex-col overflow-hidden rounded-[28px] lg:sticky lg:top-[calc(var(--alto-encabezado)+16px)] lg:max-h-[calc(100dvh-var(--alto-encabezado)-32px)]">
      {/* Si el contenido no cabe en la pantalla (descuento abierto, lista del plan desplegada), solo esta parte se desplaza: la acción principal queda fija al pie. */}
      <div className="min-h-0 flex-1 lg:overflow-y-auto">
      <div className="px-7 pb-5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 [&>.esquina>button]:-mr-3.5 [&_[role=group]]:basis-full [&_[role=group]]:pb-3">
          <h2 className="text-[13px] font-semibold leading-[18px] text-terciario">Resumen</h2>
          <div className="esquina contents">{esquina}</div>
        </div>
        <p className="mt-2 text-sm leading-5 text-secundario">{rotuloTotal(textoTotal, cuotasDifieren)}</p>
        {/* El total grande; con rango (lo opcional cambia el máximo) baja de tamaño para no partirse en el ancho del resumen. */}
        <p className={`num mt-0.5 font-semibold ${rango ? 'text-[28px] leading-8 tracking-[-0.02em]' : 'text-[46px] leading-[48px] tracking-[-0.025em]'}`} aria-live="polite">{rangoTexto(neto)}</p>
        {rango && <p className="mt-1 text-[13px] leading-[18px] text-terciario">El mínimo es sin lo opcional; el máximo, con todo.</p>}
        {cuotas.map((c) => (
          <p key={c.nombre} className="num mt-2.5 text-[13px] leading-[19px] text-terciario">{c.nombre}: prima de {formatearMonto(c.prima)} y {c.meses} cuotas de {formatearMonto(c.mensualidad)}
            {c.contado !== null && ` (${formatearMonto(c.prima + c.mensualidad * c.meses)} en cuotas; ${formatearMonto(c.contado)} de contado)`}</p>
        ))}
        {cuotasDifieren && <p className="num mt-2 text-[13px] font-medium leading-[19px]">{textoTotalEnCuotas(cuotas.map((c) => ({ nombre: c.nombre, cuotas: c, opcional: c.opcional })), enCuotas)} {NOTA_DESCUENTOS_EN_CUOTAS}</p>}
      </div>
      <div className={`${seccion} pb-1.5 pt-3.5`}>
        {ordenadas.length === 0 && <p className="pb-2 text-secundario">Cuando agregue tratamientos verá aquí el total.</p>}
        {ordenadas.map((e, n) => {
          const t = totales.find((x) => x.etapaId === e.id)
          return (
            <div key={e.id} className="flex min-h-[30px] items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">{nombreDeEtapa(e.nombre, n + 1)}</span>
              <b className="num whitespace-nowrap font-semibold">{t ? rangoTexto(t.neto) : formatearMonto(0)}</b>
            </div>
          )
        })}
        {(descuentos > 0 || descuentoMax > 0) && (
          <div className="flex min-h-[30px] items-baseline justify-between gap-4 text-secundario">
            {/* Las etapas de arriba ya vienen descontadas: sin "ya incluidos" parecería que hay que restarlo otra vez. */}
            <span>Descuentos (ya incluidos)</span>
            <b className="num whitespace-nowrap font-medium">{textoDescuento({ min: descuentos, max: descuentoMax })}</b>
          </div>
        )}
        <fieldset disabled={bloqueado} className="m-0 min-w-0 border-0 p-0 [&_[role=group]]:py-2">
          <div className="[&>button]:-ml-3.5"><DescuentoEditor etiqueta="Descuento de todo el plan" descuento={descuentoPlan} onGuardar={onGuardarDescuentoPlan} tope={totales.reduce((s, t) => s + t.neto.max, 0)} /></div>
        </fieldset>
      </div>
      <fieldset disabled={bloqueado} className={`${seccion} m-0 min-w-0 border-x-0 border-b-0 py-3.5`}>
        <CampoGuardado enFila etiqueta="Texto del total (sale igual en el PDF)" valor={textoTotal} placeholder="Total"
          ayuda="Cambia solo la palabra que acompaña al monto. Vacío, dice «Total»."
          validar={(t) => (t.length > MAX_TEXTO_TOTAL ? `Use ${MAX_TEXTO_TOTAL} letras o menos.` : null)} onGuardar={onGuardarTextoTotal} />
      </fieldset>
      {lista}
      </div>
      {children && <div className="shrink-0 border-t border-linea px-5 pb-5 pt-4">{children}</div>}
    </aside>
  )
}
