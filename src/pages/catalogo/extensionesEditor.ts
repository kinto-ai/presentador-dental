// Las piezas de Tiptap del editor de Documentos, sin React: así se pueden probar con node (el esquema del editor tiene que aceptar todo lo que guarda arbol.ts).
import { Extension, Node, mergeAttributes } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Blockquote } from '@tiptap/extension-blockquote'
import { ListItem } from '@tiptap/extension-list'
import { TextStyle } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import Image from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { TAMANOS, RUTA_IMAGEN, ANCHOS_IMAGEN, colorAHex } from '../../documento/arbol.ts'

/** Tamaño de letra por nombre (lista cerrada de arbol.ts), como atributo de la marca de estilo de texto. */
export const Tamano = Extension.create({
  name: 'tamano',
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: { tamano: {
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute('data-tamano'),
      renderHTML: (a: Record<string, unknown>) => (typeof a.tamano === 'string' && Object.hasOwn(TAMANOS, a.tamano) ? { 'data-tamano': a.tamano, style: `font-size:${TAMANOS[a.tamano as keyof typeof TAMANOS]}em` } : {}),
    } } }]
  },
})

/** Color de letra (hexadecimal). Un color pegado de Word como rgb(...) se pasa a hexadecimal al leerlo; uno que no es un color se descarta: si no, se vería en pantalla y se perdería al guardar. */
export const Letra = Extension.create({
  name: 'letra',
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: { color: {
      default: null,
      parseHTML: (el: HTMLElement) => colorAHex(el.style.color),
      renderHTML: (a: Record<string, unknown>) => (colorAHex(a.color) ? { style: `color:${colorAHex(a.color)}` } : {}),
    } } }]
  },
})

/** Resaltado con el mismo cuidado con el color. */
export const Resaltado = Highlight.extend({
  addAttributes() {
    return { color: {
      default: null,
      parseHTML: (el: HTMLElement) => colorAHex(el.getAttribute('data-color') || el.style.backgroundColor),
      renderHTML: (a: Record<string, unknown>) => (colorAHex(a.color) ? { 'data-color': colorAHex(a.color), style: `background-color:${colorAHex(a.color)};color:inherit` } : {}),
    } }
  },
})

/** Sangría de párrafos y títulos (las listas se sangran con sus propios niveles). */
export const Sangria = Extension.create({
  name: 'sangria',
  addGlobalAttributes() {
    return [{ types: ['paragraph', 'heading'], attributes: { sangria: {
      default: null,
      parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-sangria')) || null,
      renderHTML: (a: Record<string, unknown>) => (typeof a.sangria === 'number' && a.sangria > 0 ? { 'data-sangria': String(a.sangria), style: `margin-left:${a.sangria * 24}px` } : {}),
    } } }]
  },
})

/** Recuadro que NO se imprime: notas para quien edita el documento. */
export const NotaInterna = Node.create({
  name: 'notaInterna', group: 'block', content: '(paragraph | heading | bulletList | orderedList | blockquote)+', defining: true,
  parseHTML() { return [{ tag: 'div[data-nota-interna]' }] },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-nota-interna': '', class: 'nota-interna' }), 0] },
})

/** El aviso amarillo que sí se imprime (el de borrador de los documentos de fábrica). */
export const Aviso = Node.create({
  name: 'aviso', group: 'block', content: 'inline*', defining: true,
  parseHTML() { return [{ tag: 'div[data-aviso]' }] },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-aviso': '', class: 'aviso-doc' }), 0] },
})

/** La imagen guarda su RUTA del almacenamiento (lo único que se queda en el documento); `src` es la dirección firmada que solo sirve para mostrarla aquí. */
export const Imagen = Image.extend({
  addAttributes() {
    // La ruta y el ancho viajan en el HTML interno del editor (data-ruta, data-ancho): así sobreviven a copiar, cortar y pegar una imagen. Misma validación que el árbol.
    return {
      ...this.parent?.(),
      ruta: { default: null, rendered: false, parseHTML: (el: HTMLElement) => { const r = el.getAttribute('data-ruta'); return r && RUTA_IMAGEN.test(r) ? r : null } },
      ancho: { default: null, rendered: false, parseHTML: (el: HTMLElement) => { const a = Number(el.getAttribute('data-ancho')); return (ANCHOS_IMAGEN as readonly number[]).includes(a) ? a : null } },
    }
  },
  renderHTML({ HTMLAttributes, node }) {
    const ancho = node.attrs.ancho as number | null
    const ruta = node.attrs.ruta as string | null
    return ['img', mergeAttributes(HTMLAttributes, ancho ? { style: `width:${ancho}%`, 'data-ancho': String(ancho) } : {}, ruta ? { 'data-ruta': ruta } : {})]
  },
})


// El esquema del editor es el MISMO que la lista cerrada de arbol.ts (HIJOS): lo que el editor deja escribir es lo que se guarda, nada se tira en silencio.
const CONTENIDO_CELDA = '(paragraph | heading | bulletList | orderedList | image)+'
const CeldaTabla = TableCell.extend({ content: CONTENIDO_CELDA })
const CeldaHeader = TableHeader.extend({ content: CONTENIDO_CELDA })

/** Todo lo que el editor sabe hacer. Sin enlaces, código, subíndice ni tipo de letra: no hay botón, y aunque llegara pegado, el árbol limpio no lo deja pasar. */
export const extensionesDelEditor = [
  StarterKit.configure({ link: false, code: false, codeBlock: false, heading: { levels: [1, 2, 3] }, listItem: false, blockquote: false }),
  ListItem.extend({ content: 'paragraph (paragraph | bulletList | orderedList)*' }), Blockquote.extend({ content: '(paragraph | bulletList | orderedList)+' }),
  TextStyle, Letra, Tamano, Sangria, Resaltado.configure({ multicolor: true }), TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Table, TableRow, CeldaTabla, CeldaHeader, Imagen.configure({ allowBase64: false }), NotaInterna, Aviso,
]
