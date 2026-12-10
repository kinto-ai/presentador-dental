import { lazy, Suspense, useRef } from 'react'
import type { Documento } from '../../documento/arbol'
import { campo } from '../../ui'

// Tiptap pesa: se baja solo cuando alguien abre un documento para verlo o escribirlo, no con la entrada de la app.
const EditorVisual = lazy(() => import('./EditorVisual'))

/**
 * El documento con su barra de formato en español (editor visual). Lo que guarda es el árbol de documento/arbol.ts, el mismo que dibujan la vista previa y el PDF.
 * Para cambiar el documento de golpe (descartar cambios, volver al texto de fábrica) se cambia la `clave` desde afuera: así se arma de nuevo el editor.
 */
export function EditorFormato({ valor, alCambiar, soloLectura, clinicaId, etiqueta }: {
  valor: Documento; alCambiar: (d: Documento, seTira: boolean) => void; soloLectura: boolean; clinicaId: string; etiqueta: string
}) {
  // El documento de partida se queda fijo: lo que el editor emite no se le devuelve (haría saltar el cursor).
  const inicial = useRef(valor)
  return (
    <Suspense fallback={<p role="status" className="rounded-[12px] border border-linea p-4 text-secundario">Abriendo el editor…</p>}>
      <EditorVisual valor={inicial.current} alCambiar={alCambiar} soloLectura={soloLectura} clinicaId={clinicaId} etiqueta={etiqueta} />
    </Suspense>
  )
}

/** Solo el cuadro de texto: las opciones de pago no entran al editor visual, siguen con su formulario y su markdown propios. */
export function EditorTexto({ valor, onChange, soloLectura, etiqueta, filas = 18 }: { valor: string; onChange: (t: string) => void; soloLectura: boolean; etiqueta: string; filas?: number }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm text-secundario">{etiqueta}</span>
      <textarea aria-label={etiqueta} className={`${campo} h-auto py-2.5 font-mono text-[0.9rem] leading-relaxed`} rows={filas} value={valor} readOnly={soloLectura} spellCheck onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
