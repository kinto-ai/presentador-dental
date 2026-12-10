// Los tres pasos del plan, siempre visibles: pestañas de texto con raya cobalto abajo (no pastillas: la barra de arriba ya es de pastillas y las especialidades son filtros grises).
const PASOS = [
  { id: 'diagnostico', texto: '1 · Diagnóstico' },
  { id: 'plan', texto: '2 · Plan' },
  { id: 'documento', texto: '3 · Documento' },
] as const
export type Paso = (typeof PASOS)[number]['id']

/** `alaIzquierda`: las pestañas arrancan en el borde izquierdo (el paso Plan las pone en su propia fila); si no, se van a la derecha del título. */
export function PasosPlan({ planId, activo, disponibles = ['diagnostico'], alaIzquierda = false }: { planId: string; activo: Paso; disponibles?: Paso[]; alaIzquierda?: boolean }) {
  // La raya baja 1 px (-mb-px) para tapar la línea de la hoja debajo de la pestaña activa.
  const base = 'flex h-12 items-center whitespace-nowrap border-b-2 text-sm font-semibold sm:text-[15px] transition-colors duration-100 -mb-px'
  return (
    <nav aria-label="Pasos del plan" className={`flex flex-wrap gap-x-5 sm:gap-x-8 ${alaIzquierda ? '' : 'sm:ml-auto'}`}>
      {PASOS.map((p) =>
        !disponibles.includes(p.id) ? (
          <span key={p.id} aria-disabled="true" title="Disponible pronto" className={`${base} cursor-not-allowed border-transparent text-terciario/60`}>{p.texto}</span>
        ) : (
          <a key={p.id} href={`#/planes/${planId}/${p.id}`} aria-current={activo === p.id ? 'step' : undefined}
            className={`${base} ${activo === p.id ? 'border-accion text-accion' : 'border-transparent text-terciario hover:text-texto'}`}>{p.texto}</a>
        ),
      )}
    </nav>
  )
}
