import { nombreDeEtapa } from '../../lib/etapasOrden'
import { conteoDelPlan, textoConteo } from '../../lib/conteoPlan'
import { Icono } from '../../iconos'
import type { EtapaFila, ItemFila } from './tipos'

/** La lista del plan con conteo: cuántos tratamientos hay en total, por etapa y cuántos son opcionales. Cerrada ya dice el total; abierta, cada tratamiento lleva a su línea. */
export function ListaDelPlan({ etapas, items, alIr }: { etapas: EtapaFila[]; items: ItemFila[]; /** Abre la etapa de la línea (las etapas se pliegan) antes de llevar hasta ella. */ alIr?: (itemId: string) => void }) {
  const c = conteoDelPlan(etapas, items)
  const ir = (id: string) => {
    alIr?.(id)
    // La etapa se abre en el próximo dibujo: recién ahí la línea tiene lugar en la página.
    window.setTimeout(() => document.getElementById(`item-${id}`)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 50)
  }
  return (
    <details className="group border-t border-linea">
      <summary className="flex min-h-[52px] cursor-pointer select-none items-center gap-2 px-7 py-2 hover:bg-white/[0.06] focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
        <span className="flex-1 font-semibold">Lista del plan</span>
        <span className="num text-sm text-secundario" aria-live="polite">{textoConteo(c.total, c.opcionales)}</span>
        <Icono nombre="abajo" className="size-[18px] shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-3 px-5 pb-4 pt-1">
        {c.total === 0 && <p className="text-sm text-secundario">Todavía no hay tratamientos.</p>}
        {c.etapas.map((e, n) => ({ ...e, nombre: nombreDeEtapa(e.nombre, n + 1) })).filter((e) => e.total > 0).map((e) => (
          <section key={e.id} aria-label={e.nombre}>
            <h3 className="flex items-baseline justify-between gap-3 px-2 text-sm font-semibold"><span className="min-w-0 break-words">{e.nombre}</span><span className="num shrink-0 font-normal text-secundario">{textoConteo(e.total, e.opcionales)}</span></h3>
            <ul className="mt-1">
              {items.filter((i) => i.etapa_id === e.id).sort((a, b) => a.orden - b.orden).map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => ir(i.id)} className="flex min-h-10 w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left text-sm hover:bg-white/[0.1]">
                    <span className="min-w-0 break-words">{i.nombre}</span>
                    {i.opcional && <span className="shrink-0 text-xs font-semibold text-secundario">Opcional</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  )
}
