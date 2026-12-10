// La dentadura y la rueda de solo lectura, a partir de lo mismo que usa el PDF (armarVista): el diagnóstico de hoy y, si se pide, lo planeado en azul.
// Con dentición mixta van las dos una debajo de la otra, cada una con su título, igual que en el documento.
import { DentaduraPantalla } from './DentaduraPantalla'
import { CATEGORIAS, type CategoriaId } from './mapa'
import { ATENCION, BIEN, gajo, punto } from './ruedaGeometria'
import type { Dentaduras } from './vista'

const TITULO = 'text-sm font-semibold text-secundario'

export function DentaduraVista({ vista, modo }: { vista: Dentaduras; modo: 'diagnostico' | 'plan' }) {
  const plan = modo === 'plan'
  const estado = { diagnostico: vista.diagnostico, plan: plan ? vista.plan : {}, sinDibujo: plan ? vista.sinDibujoPlan : vista.sinDibujoDiagnostico }
  const etiqueta = plan ? 'Dentadura con la situación de hoy y lo planeado en azul' : 'Dentadura con lo diagnosticado'
  if (!vista.mixta) return <DentaduraPantalla den={vista.den} {...estado} etiqueta={etiqueta} />
  return (
    <div className="flex flex-col gap-5">
      <div><p className={`${TITULO} mb-2`}>Dientes de leche</p><DentaduraPantalla den="temporal" {...estado} referencia etiqueta={`${etiqueta}, dientes de leche`} /></div>
      <div><p className={`${TITULO} mb-2`}>Dientes permanentes</p><DentaduraPantalla den="permanente" {...estado} referencia etiqueta={`${etiqueta}, dientes permanentes`} /></div>
    </div>
  )
}

/** Cuántos gajos de la rueda están en atención. */
export const enAtencion = (rueda: Dentaduras['rueda']) => CATEGORIAS.filter((k) => rueda[k.id]).length

const TAM = 200
/**
 * La rueda de 8 categorías, con la misma lógica, los mismos nombres y los mismos estados que la del PDF. Atención = gajo oscuro con su número en blanco; "Sin hallazgos" = gajo claro: se distinguen sin el color, y la lista dice la palabra.
 * Con `onAlternar` cada sector se puede encender o apagar a mano (regla): el gajo del dibujo y la fila de la lista son botones (`aria-pressed`, con el nombre del sector); lo tocado a mano lo dice la fila.
 */
export function RuedaPantalla({ vista, onAlternar }: { vista: Dentaduras; onAlternar?: (id: CategoriaId) => void }) {
  const c = TAM / 2, r1 = c - 2, r0 = r1 * 0.44, n = enAtencion(vista.rueda)
  const vacia = !vista.hayRueda
  return (
    <div className="flex flex-col gap-4">
      {vacia && <p className="rounded-[12px] border border-linea bg-superficie px-4 py-3.5 text-secundario" role="status">Todavía no hay hallazgos anotados. Cuando agregue el diagnóstico, esta rueda mostrará en cuáles de las 8 áreas hay algo que atender.{onAlternar ? ' También puede encender un área tocándola.' : ''}</p>}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <svg viewBox={`0 0 ${TAM} ${TAM}`} width={TAM} height={TAM} role="img" aria-label={`${n} de 8 áreas en atención`} className="shrink-0">
          {CATEGORIAS.map((k, i) => {
            const e = vista.rueda[k.id] ? ATENCION : BIEN
            const [x, y] = punto(c, c, (r0 + r1) / 2, i * 45 + 22.5).split(' ').map(Number)
            return (
              <g key={k.id} onClick={onAlternar ? () => onAlternar(k.id) : undefined} style={onAlternar ? { cursor: 'pointer' } : undefined}>
                <path d={gajo(c, c, r0, r1, i * 45 + 1.5, (i + 1) * 45 - 1.5)} fill={e.fondo} stroke={e.borde} strokeWidth={vista.rueda[k.id] ? 2 : 1.2} />
                <text x={x} y={y + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill={e.tinta} pointerEvents="none">{i + 1}</text>
              </g>
            )
          })}
          <text x={c} y={c + 4} textAnchor="middle" fontSize="26" fontWeight="700" fill="#14171A">{n}</text>
          <text x={c} y={c + 19} textAnchor="middle" fontSize="10" fill="#5F6670">de 8</text>
        </svg>
        <ul className="min-w-0 flex-1 basis-64">
          {CATEGORIAS.map((k, i) => {
            const e = vista.rueda[k.id] ? ATENCION : BIEN
            const aMano = typeof vista.manual[k.id] === 'boolean'
            const fila = (
              <>
                <span aria-hidden className="num grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold" style={{ background: e.fondo, borderColor: e.borde, color: e.tinta }}>{i + 1}</span>
                <span className="min-w-0 flex-1 text-left">{k.texto}{aMano && <span className="ml-2 text-xs text-secundario">a mano</span>}</span>
                <span className={`shrink-0 text-sm ${vista.rueda[k.id] ? 'font-bold' : 'text-secundario'}`} style={vista.rueda[k.id] ? { color: ATENCION.borde } : undefined}>{vista.rueda[k.id] ? 'Atención' : vista.ruedaAuto[k.id] ? 'Apagado a mano' : 'Sin hallazgos'}</span>
              </>
            )
            return (
              <li key={k.id}>
                {onAlternar
                  ? <button type="button" aria-pressed={vista.rueda[k.id]} onClick={() => onAlternar(k.id)} className="flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-1 py-1 hover:bg-black/5 active:scale-[0.99]">{fila}</button>
                  : <div className="flex items-center gap-2.5 py-1">{fila}</div>}
              </li>
            )
          })}
          {vista.sinClasificar > 0 && (
            <li className="pt-2 text-sm text-secundario">
              {vista.sinClasificar === 1 ? 'Además hay 1 hallazgo que esta rueda no clasifica; está en la lista de lo encontrado.' : `Además hay ${vista.sinClasificar} hallazgos que esta rueda no clasifica; están en la lista de lo encontrado.`}
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
