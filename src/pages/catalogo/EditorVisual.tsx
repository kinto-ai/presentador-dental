// El editor visual de Documentos (Tiptap, licencia MIT). Se baja solo al abrir un documento (EditorFormato.tsx lo carga con import diferido), no con la entrada de la app.
// Lo que guarda es el árbol JSON de documento/arbol.ts: nada de HTML. Todo lo que sale de aquí pasa por limpiarDocumento, que solo deja nodos, marcas y atributos de la lista cerrada.
// No van, a propósito: código HTML a mano, emoticones, caracteres especiales, subíndice ni tipo de letra.
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { contenidoPerdido, limpiarDocumento, MAX_SANGRIA, type Documento, type Nodo } from '../../documento/arbol'
import { extensionesDelEditor } from './extensionesEditor'
import { MARCADORES_ANEXO } from '../../documento/anexos'
import { problemaDeImagen } from '../../documento/imagenes'
import { reducirImagenDocumento, rutaDeImagenNueva } from '../../lib/imagenesDocumento'
import { verArchivo } from '../../lib/db'
import { supabase } from '../../lib/supabase'
import { avisar } from '../../ui'

// ── De la ruta guardada a la dirección que se ve ─────────────────────────────────────────────────────────────────────────
async function conDirecciones(doc: Documento): Promise<Nodo[]> {
  const poner = async (n: Nodo): Promise<Nodo> => {
    if (n.type === 'image' && typeof n.attrs?.ruta === 'string') return { ...n, attrs: { ...n.attrs, src: (await verArchivo(n.attrs.ruta)) ?? '' } }
    return n.content ? { ...n, content: await Promise.all(n.content.map(poner)) } : n
  }
  return Promise.all(doc.content.map(poner))
}

/** Cuántas listas pueden ir una dentro de otra. */
const MAX_NIVELES_LISTA = 8

const ROTULOS: Record<(typeof MARCADORES_ANEXO)[number], string> = {
  clinica_nombre: 'Nombre de la clínica', clinica_direccion: 'Dirección de la clínica', clinica_telefonos: 'Teléfonos de la clínica', clinica_correo: 'Correo de la clínica',
  paciente_nombre: 'Nombre del paciente', paciente_cedula: 'Cédula del paciente', encargado_nombre: 'Nombre del encargado', encargado_cedula: 'Cédula del encargado',
  fecha: 'Fecha', tratamiento_nombre: 'Tratamiento', profesional_nombre: 'Nombre del profesional', profesional_codigo: 'Código del profesional', monto_total: 'Monto total', fecha_vencimiento: 'Fecha de vencimiento',
}
const ICONOS = {
  deshacer: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', rehacer: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  izquierda: 'M4 6h16M4 10h10M4 14h16M4 18h10', centro: 'M4 6h16M7 10h10M4 14h16M7 18h10', derecha: 'M4 6h16M10 10h10M4 14h16M10 18h10', justificar: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  vinetas: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', numerada: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v4M4 14.5c0-1 2.5-1 2.5.3S4 16 4 17.5h2.7',
  masSangria: 'M4 5h16M12 10h8M12 15h8M4 20h16M4 9l3 2.5L4 14', menosSangria: 'M4 5h16M12 10h8M12 15h8M4 20h16M7 9l-3 2.5L7 14',
  cita: 'M7 8c-2 1-3 3-3 5v3h5v-5H6.5c0-1.3.7-2 1.5-2.5M16 8c-2 1-3 3-3 5v3h5v-5h-2.5c0-1.3.7-2 1.5-2.5',
  tabla: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14', imagen: 'M4 5h16v14H4zM8 10.5h.01M4 16l5-4.5 4 3.5 3-2.5 4 3', linea: 'M4 12h16', nota: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h6M9 16h6',
  resaltado: 'm4 20 3.5-.5 11-11-3-3-11 11zM13 8l3 3', letra: 'M6 19 12 5l6 14M8.5 14h7',
} as const
const Ico = ({ d }: { d: string }) => <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

const clase = 'inline-flex h-11 min-w-11 items-center justify-center rounded-[12px] border border-linea bg-superficie px-2.5 text-[0.95rem] transition duration-100 hover:bg-black/[0.04] active:scale-[0.97] active:bg-black/[0.07] disabled:opacity-40 disabled:active:scale-100 aria-pressed:border-accion aria-pressed:bg-info-fondo aria-pressed:text-accion focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_rgba(13,52,183,0.35)]'
const grupo = 'flex flex-wrap items-center gap-1 rounded-[14px] bg-black/[0.03] p-1'

function Boton({ etiqueta, activo, alPulsar, deshabilitado, children }: { etiqueta: string; activo?: boolean; alPulsar: () => void; deshabilitado?: boolean; children: ReactNode }) {
  // onMouseDown con preventDefault: el clic no le quita la selección al texto (el botón actúa sobre lo que está marcado).
  return <button type="button" aria-label={etiqueta} title={etiqueta} aria-pressed={activo === undefined ? undefined : activo} disabled={deshabilitado} onMouseDown={(e) => e.preventDefault()} onClick={alPulsar} className={clase}>{children}</button>
}

const ESTILO = `
.doc-editor .ProseMirror { min-height: 220px; padding: 1rem 1.1rem; outline: none; line-height: 1.55; font-size: 0.97rem; }
.doc-editor .ProseMirror > * + * { margin-top: 0.5rem; }
.doc-editor h1 { font-size: 1.6rem; font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; }
.doc-editor h2 { font-size: 1.25rem; font-weight: 700; line-height: 1.25; }
.doc-editor h3 { font-size: 1.05rem; font-weight: 700; }
.doc-editor ul { list-style: disc; padding-left: 1.4rem; }
.doc-editor ol { list-style: decimal; padding-left: 1.6rem; }
.doc-editor li > p { margin: 0; }
.doc-editor blockquote { border-left: 3px solid #0F766E; background: #F4F6F8; padding: 0.35rem 0.8rem; }
.doc-editor hr { border: 0; border-top: 1px solid #D5DADF; margin: 0.8rem 0; }
.doc-editor table { width: 100%; table-layout: fixed; border-collapse: collapse; }
.doc-editor td, .doc-editor th { padding: 0.25rem 0.5rem; vertical-align: top; outline: 1px dashed #D5DADF; position: relative; }
.doc-editor th { font-weight: 700; text-align: left; }
.doc-editor .selectedCell { background: rgba(13, 52, 183, 0.12); }
.doc-editor img { max-width: 100%; height: auto; border-radius: 4px; }
.doc-editor img.ProseMirror-selectednode { outline: 3px solid #0F766E; }
.doc-editor .nota-interna { border: 1.5px dashed #8A9199; border-radius: 10px; padding: 0.5rem 0.75rem; background: #F7F8F9; color: #3C434A; }
.doc-editor .nota-interna::before { content: 'Nota interna (no se imprime)'; display: block; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #5F6670; margin-bottom: 0.25rem; }
.doc-editor .aviso-doc { background: #FFF6E0; color: #7A4B00; border-radius: 8px; padding: 0.5rem 0.7rem; font-size: 0.88rem; }
.doc-editor .ProseMirror p.es-vacio:first-child::before { content: attr(data-placeholder); color: #8A9199; pointer-events: none; float: left; height: 0; }
@media (prefers-reduced-motion: reduce) { .doc-editor * { transition: none !important; } }
`

/**
 * El editor con su barra en español. `valor` es el documento de partida (cambiarlo del todo se hace cambiando la `key` desde afuera); `alCambiar` recibe el documento limpio
 * en cada cambio. El interruptor «Borrador» no está aquí: es del documento y lo pone quien lo usa.
 */
export default function EditorVisual({ valor, alCambiar, soloLectura, clinicaId, etiqueta }: {
  valor: Documento; alCambiar: (d: Documento, seTira: boolean) => void; soloLectura: boolean; clinicaId: string; etiqueta: string
}) {
  const [inicial, setInicial] = useState<Nodo[] | null>(null)
  useEffect(() => { let vivo = true; void conDirecciones(valor).then((c) => { if (vivo) setInicial(c) }); return () => { vivo = false } }, [valor])
  if (!inicial) return <p role="status" className="rounded-[12px] border border-linea p-4 text-secundario">Abriendo el documento…</p>
  return <Cuerpo inicial={inicial} alCambiar={alCambiar} soloLectura={soloLectura} clinicaId={clinicaId} etiqueta={etiqueta} />
}

function Cuerpo({ inicial, alCambiar, soloLectura, clinicaId, etiqueta }: { inicial: Nodo[]; alCambiar: (d: Documento, seTira: boolean) => void; soloLectura: boolean; clinicaId: string; etiqueta: string }) {
  const [subiendo, setSubiendo] = useState(false)
  const archivo = useRef<HTMLInputElement>(null)
  const barra = useRef<HTMLDivElement>(null)
  const editor = useEditor({
    extensions: extensionesDelEditor,
    content: { type: 'doc', content: inicial },
    editable: !soloLectura,
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': etiqueta, spellcheck: 'true' } },
    onUpdate: ({ editor: e }) => {
      if (soloLectura) return // quien solo mira nunca cambia nada (ni el párrafo vacío que el editor agrega al final)
      const crudo = e.getJSON()
      const limpio = limpiarDocumento(crudo, clinicaId)
      alCambiar(limpio, contenidoPerdido(crudo, limpio)) // si el editor tiene algo que no se guarda, quien escribe se entera
    },
  })
  const estado = useEditorState({
    editor,
    selector: ({ editor: e }) => !e ? null : ({
      negrita: e.isActive('bold'), cursiva: e.isActive('italic'), subrayado: e.isActive('underline'), tachado: e.isActive('strike'),
      izq: e.isActive({ textAlign: 'left' }), cen: e.isActive({ textAlign: 'center' }), der: e.isActive({ textAlign: 'right' }), jus: e.isActive({ textAlign: 'justify' }),
      vinetas: e.isActive('bulletList'), numerada: e.isActive('orderedList'), cita: e.isActive('blockquote'), nota: e.isActive('notaInterna'),
      h: e.isActive('heading', { level: 1 }) ? '1' : e.isActive('heading', { level: 2 }) ? '2' : e.isActive('heading', { level: 3 }) ? '3' : '',
      tamano: (e.getAttributes('textStyle').tamano as string | undefined) ?? '',
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '#14171A', resaltado: (e.getAttributes('highlight').color as string | undefined) ?? '#FFF3A0',
      tabla: e.isActive('table'), imagen: e.isActive('image'), ancho: (e.getAttributes('image').ancho as number | null) ?? 100,
      deshacer: e.can().undo(), rehacer: e.can().redo(),
      sangria: Number(e.getAttributes(e.isActive('heading') ? 'heading' : 'paragraph').sangria ?? 0),
    }),
  })
  if (!editor || !estado) return null
  const c = () => editor.chain().focus()
  const nivelesDeLista = () => { const { $from } = editor.state.selection; let n = 0; for (let d = $from.depth; d > 0; d--) { const t = $from.node(d).type.name; if (t === 'bulletList' || t === 'orderedList') n++ } return n }

  async function subirImagen(f: File) {
    const problema = problemaDeImagen(f)
    if (problema) return avisar(problema, true)
    setSubiendo(true)
    try {
      // Se reduce antes de subir: lado mayor de 1.600 px, orientación real y tipo verdadero (así un PDF con varias fotos de celular no pasa los 10 MB del almacenamiento).
      const r = await reducirImagenDocumento(f)
      if ('error' in r) return avisar(r.error, true)
      const ruta = rutaDeImagenNueva(clinicaId, r.tipo)
      const { error } = await supabase.storage.from('clinica-archivos').upload(ruta, r.blob, { contentType: r.tipo })
      const url = error ? null : await verArchivo(ruta)
      if (!url) return avisar('No se pudo subir la imagen. Revise su internet e intente de nuevo.', true)
      editor!.chain().focus().insertContent({ type: 'image', attrs: { src: url, alt: '', ruta } }).run()
    } finally { setSubiendo(false) }
  }

  /** Flechas izquierda y derecha pasan de un control de la barra al siguiente (Tab también lo hace). */
  function flechas(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    if ((e.target as HTMLElement).tagName === 'INPUT') return
    const controles = [...(barra.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select, input[type=color]') ?? [])]
    const i = controles.indexOf(e.target as HTMLElement)
    if (i < 0) return
    e.preventDefault()
    controles[(i + (e.key === 'ArrowRight' ? 1 : controles.length - 1)) % controles.length]?.focus()
  }
  const sangrar = (delta: 1 | -1) => {
    // Las sublistas tienen tope (MAX_NIVELES_LISTA): más hondo, el árbol del documento no las guardaría.
    if (editor.isActive('listItem')) return void (delta > 0 ? (nivelesDeLista() >= MAX_NIVELES_LISTA ? c() : c().sinkListItem('listItem')) : c().liftListItem('listItem')).run()
    const tipo = editor.isActive('heading') ? 'heading' : 'paragraph'
    const n = Math.min(MAX_SANGRIA, Math.max(0, estado.sangria + delta))
    c().updateAttributes(tipo, { sangria: n || null }).run()
  }
  const selectClase = 'h-11 rounded-[12px] border border-linea bg-superficie px-2 text-[0.95rem] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_rgba(13,52,183,0.35)]'

  return (
    <div className="doc-editor flex flex-col gap-2">
      <style>{ESTILO}</style>
      {!soloLectura && (
        <div ref={barra} role="toolbar" aria-label="Formato del texto" aria-orientation="horizontal" onKeyDown={flechas} className="flex flex-wrap gap-1.5">
          <div className={grupo} role="group" aria-label="Historial">
            <Boton etiqueta="Deshacer" alPulsar={() => void c().undo().run()} deshabilitado={!estado.deshacer}><Ico d={ICONOS.deshacer} /></Boton>
            <Boton etiqueta="Rehacer" alPulsar={() => void c().redo().run()} deshabilitado={!estado.rehacer}><Ico d={ICONOS.rehacer} /></Boton>
          </div>
          <div className={grupo} role="group" aria-label="Estilo de letra">
            <Boton etiqueta="Negrita (Ctrl+B)" activo={estado.negrita} alPulsar={() => void c().toggleBold().run()}><span className="font-bold">N</span></Boton>
            <Boton etiqueta="Cursiva (Ctrl+I)" activo={estado.cursiva} alPulsar={() => void c().toggleItalic().run()}><span className="italic">C</span></Boton>
            <Boton etiqueta="Subrayado (Ctrl+U)" activo={estado.subrayado} alPulsar={() => void c().toggleUnderline().run()}><span className="underline">S</span></Boton>
            <Boton etiqueta="Tachado" activo={estado.tachado} alPulsar={() => void c().toggleStrike().run()}><span className="line-through">T</span></Boton>
          </div>
          <div className={grupo} role="group" aria-label="Título, tamaño y color">
            <select aria-label="Tipo de párrafo" className={selectClase} value={estado.h} onChange={(e) => { const v = e.target.value; if (v) void c().setHeading({ level: Number(v) as 1 | 2 | 3 }).run(); else void c().setParagraph().run() }}>
              <option value="">Párrafo</option><option value="1">Título</option><option value="2">Subtítulo</option><option value="3">Título pequeño</option>
            </select>
            <select aria-label="Tamaño de letra" className={selectClase} value={estado.tamano} onChange={(e) => { const v = e.target.value; if (v) void c().setMark('textStyle', { tamano: v }).run(); else void c().setMark('textStyle', { tamano: null }).removeEmptyTextStyle().run() }}>
              <option value="">Normal</option><option value="pequeno">Pequeña</option><option value="mediano">Mediana</option><option value="grande">Grande</option><option value="enorme">Muy grande</option>
            </select>
            <label className={`${clase} cursor-pointer gap-1 focus-within:shadow-[0_0_0_3px_rgba(13,52,183,0.35)]`} title="Color de letra">
              <Ico d={ICONOS.letra} /><span className="sr-only">Color de letra</span>
              <input type="color" aria-label="Color de letra" value={estado.color.toLowerCase()} onChange={(e) => void c().setMark('textStyle', { color: e.target.value }).run()} className="size-5 cursor-pointer border-0 bg-transparent p-0" />
            </label>
            <label className={`${clase} cursor-pointer gap-1 focus-within:shadow-[0_0_0_3px_rgba(13,52,183,0.35)]`} title="Resaltado">
              <Ico d={ICONOS.resaltado} /><span className="sr-only">Color de resaltado</span>
              <input type="color" aria-label="Color de resaltado" value={estado.resaltado.toLowerCase()} onChange={(e) => void c().setHighlight({ color: e.target.value }).run()} className="size-5 cursor-pointer border-0 bg-transparent p-0" />
            </label>
            <Boton etiqueta="Quitar color y resaltado" alPulsar={() => void c().setMark('textStyle', { color: null }).removeEmptyTextStyle().unsetHighlight().run()}><span className="text-sm">Sin color</span></Boton>
          </div>
          <div className={grupo} role="group" aria-label="Alineación">
            <Boton etiqueta="Alinear a la izquierda" activo={estado.izq} alPulsar={() => void c().setTextAlign('left').run()}><Ico d={ICONOS.izquierda} /></Boton>
            <Boton etiqueta="Centrar" activo={estado.cen} alPulsar={() => void c().setTextAlign('center').run()}><Ico d={ICONOS.centro} /></Boton>
            <Boton etiqueta="Alinear a la derecha" activo={estado.der} alPulsar={() => void c().setTextAlign('right').run()}><Ico d={ICONOS.derecha} /></Boton>
            <Boton etiqueta="Justificar" activo={estado.jus} alPulsar={() => void c().setTextAlign('justify').run()}><Ico d={ICONOS.justificar} /></Boton>
          </div>
          <div className={grupo} role="group" aria-label="Listas y sangría">
            <Boton etiqueta="Lista con viñetas" activo={estado.vinetas} alPulsar={() => void c().toggleBulletList().run()}><Ico d={ICONOS.vinetas} /></Boton>
            <Boton etiqueta="Lista numerada" activo={estado.numerada} alPulsar={() => void c().toggleOrderedList().run()}><Ico d={ICONOS.numerada} /></Boton>
            <Boton etiqueta="Aumentar sangría" alPulsar={() => sangrar(1)}><Ico d={ICONOS.masSangria} /></Boton>
            <Boton etiqueta="Disminuir sangría" alPulsar={() => sangrar(-1)}><Ico d={ICONOS.menosSangria} /></Boton>
            <Boton etiqueta="Cita" activo={estado.cita} alPulsar={() => void c().toggleBlockquote().run()}><Ico d={ICONOS.cita} /></Boton>
          </div>
          <div className={grupo} role="group" aria-label="Insertar">
            <Boton etiqueta="Insertar tabla" alPulsar={() => void c().insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run()}><Ico d={ICONOS.tabla} /></Boton>
            <Boton etiqueta={subiendo ? 'Subiendo la imagen…' : 'Insertar imagen'} deshabilitado={subiendo} alPulsar={() => archivo.current?.click()}><Ico d={ICONOS.imagen} /></Boton>
            <Boton etiqueta="Insertar línea" alPulsar={() => void c().setHorizontalRule().run()}><Ico d={ICONOS.linea} /></Boton>
            <select aria-label="Insertar dato" className={selectClase} value="" onChange={(e) => { if (e.target.value) void c().insertContent(`{{${e.target.value}}}`).run() }}>
              <option value="">Insertar dato…</option>
              {MARCADORES_ANEXO.map((m) => <option key={m} value={m}>{ROTULOS[m]}</option>)}
            </select>
            <Boton etiqueta="Nota interna (no se imprime)" activo={estado.nota} alPulsar={() => void (estado.nota ? c().lift('notaInterna') : c().wrapIn('notaInterna')).run()}><Ico d={ICONOS.nota} /></Boton>
          </div>
          {estado.tabla && (
            <div className={grupo} role="group" aria-label="Tabla">
              <Boton etiqueta="Agregar fila" alPulsar={() => void c().addRowAfter().run()}><span className="text-sm">+ Fila</span></Boton>
              <Boton etiqueta="Agregar columna" alPulsar={() => void c().addColumnAfter().run()}><span className="text-sm">+ Columna</span></Boton>
              <Boton etiqueta="Quitar fila" alPulsar={() => void c().deleteRow().run()}><span className="text-sm">− Fila</span></Boton>
              <Boton etiqueta="Quitar columna" alPulsar={() => void c().deleteColumn().run()}><span className="text-sm">− Columna</span></Boton>
              <Boton etiqueta="Quitar tabla" alPulsar={() => void c().deleteTable().run()}><span className="text-sm">Quitar tabla</span></Boton>
            </div>
          )}
          {estado.imagen && (
            <div className={grupo} role="group" aria-label="Ancho de la imagen">
              {[25, 50, 75, 100].map((a) => <Boton key={a} etiqueta={`Imagen al ${a} % del ancho`} activo={estado.ancho === a} alPulsar={() => void c().updateAttributes('image', { ancho: a === 100 ? null : a }).run()}><span className="text-sm">{a} %</span></Boton>)}
            </div>
          )}
          <input ref={archivo} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-hidden="true"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void subirImagen(f) }} />
        </div>
      )}
      <div className="max-w-full overflow-x-auto rounded-[12px] border border-campo bg-superficie focus-within:border-accion focus-within:shadow-[0_0_0_3px_rgba(13,52,183,0.22)]">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}
