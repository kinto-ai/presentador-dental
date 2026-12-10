import { useEffect, useRef, useState } from 'react'
import { DentaduraConDenticion } from '../../dentadura/DentaduraConDenticion'
import { normalizar } from '../../dentadura/seleccion'
import { etiquetaDientes } from '../../lib/diagnostico'
import { cambiosPorDientes, cantidadSigueALosDientes } from '../../lib/dientesLinea'
import { avisar, avisarError } from '../../ui'
import { crearColaDientes } from '../../lib/colaDientes'
import type { Unidad } from '../../lib/totales'
import type { Dentaduras } from '../../dentadura/vista'

/** Los dientes de una línea del plan: salen dibujados en "Lo que le proponemos". Se abre con un toque y se eligen tocando la dentadura (varios a la vez, un cuadrante entero, o quitar todo).
 *  `situacion` es lo diagnosticado hoy: se dibuja de fondo para saber qué diente es cuál. */
export function SelectorDientes({ nombre, unidad, cantidad, dientes, onCambiar, situacion }: {
  nombre: string; unidad: Unidad; cantidad: number; dientes: number[]
  /** Lo que se guarda en la línea (sin avisos propios: los pone este selector): los dientes y, si la cantidad los acompaña, la cantidad nueva. */
  onCambiar: (cambios: { dientes: number[]; cantidad?: number }) => Promise<boolean>
  situacion?: Pick<Dentaduras, 'diagnostico' | 'sinDibujoDiagnostico' | 'detalleDx'>
}) {
  // Lo marcado se ve al instante. Los guardados salen de uno en uno y siempre gana el ÚLTIMO (lib/colaDientes.ts); mientras hay alguno en camino la pantalla no copia lo que
  // llega de la base (era una respuesta vieja: borraba el toque anterior). Si el último falla, vuelve a lo guardado.
  const [local, setLocal] = useState(dientes)
  const guardados = useRef({ dientes, cantidad })
  guardados.current = { dientes, cantidad }
  const sigue = useRef(false) // ¿la cantidad acompaña a los dientes? Se decide al primer toque de una racha, con lo guardado, y vale hasta que se vacía la cola
  const alCambiar = useRef(onCambiar)
  alCambiar.current = onCambiar
  const unidadActual = useRef(unidad)
  unidadActual.current = unidad
  const cola = useRef<ReturnType<typeof crearColaDientes>>(undefined)
  if (!cola.current) {
    cola.current = crearColaDientes({
      // El guardado es silencioso: un fallo intermedio, ya reemplazado por otro más nuevo, no avisa nada; se avisa "Guardado" al salir bien y el error solo si el último falló.
      enviar: async (d) => { const ok = await alCambiar.current(cambiosPorDientes(d, sigue.current)); if (ok) avisar('Guardado'); return ok },
      alFallar: () => { setLocal(guardados.current.dientes); avisarError() },
    })
  }
  useEffect(() => { if (!cola.current!.enCamino()) setLocal(dientes) }, [dientes.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const [abierto, setAbierto] = useState(false) // el dibujo solo se arma con la sección abierta: un plan largo no carga una dentadura por línea
  const cambiar = (nuevos: number[]) => {
    if (!cola.current!.enCamino()) sigue.current = cantidadSigueALosDientes(unidadActual.current, guardados.current.dientes.length, guardados.current.cantidad)
    setLocal(nuevos)
    void cola.current!.encolar(nuevos)
  }
  return (
    <details className="w-full rounded-[12px] border border-linea bg-superficie" onToggle={(e) => setAbierto(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer select-none items-center justify-between gap-3 px-3 text-sm">
        <span className="font-medium">Dientes</span>
        <span className="num text-secundario">{local.length > 0 ? etiquetaDientes(local) : 'Ninguno elegido'}</span>
      </summary>
      {abierto && <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-linea p-3">
        <p className="text-sm text-secundario">
          {unidad === 'diente' ? 'Toque los dientes de este tratamiento: la cantidad y el total se ajustan solos.' : 'Toque los dientes de este tratamiento para que salgan dibujados en el documento.'}
        </p>
        <DentaduraConDenticion contexto={nombre} seleccion={local} onCambiar={(d) => cambiar(normalizar(d))} diagnostico={situacion?.diagnostico} sinDibujo={situacion?.sinDibujoDiagnostico} detalleDx={situacion?.detalleDx}
          denInicial={local.length > 0 && local.every((d) => d > 50) ? 'temporal' : 'permanente'} />
      </div>}
    </details>
  )
}
