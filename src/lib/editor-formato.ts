// La barra del editor de Documentos: cada botón escribe, en el texto, el MISMO formato que el PDF sabe imprimir (documento/markdown.ts):
// **negrita**, *cursiva*, "## " título, "- " viñetas y "1. " lista numerada. Funciones puras: reciben el texto y la selección y devuelven lo nuevo.
export type Accion = 'negrita' | 'cursiva' | 'titulo' | 'viñetas' | 'numerada'
export type Edicion = { texto: string; desde: number; hasta: number }

const MARCA = { negrita: '**', cursiva: '*' } as const
const PREFIJO_DE_BLOQUE = /^(#{1,2} |- |\d{1,3}\. )/

/** Cuántos asteriscos seguidos hay terminando en `fin` (hacia atrás) o empezando en `inicio` (hacia adelante). */
const asteriscosAntes = (t: string, fin: number) => { let n = 0; while (fin - n - 1 >= 0 && t[fin - n - 1] === '*') n++; return n }
const asteriscosDespues = (t: string, inicio: number) => { let n = 0; while (t[inicio + n] === '*') n++; return n }

/**
 * Una línea con la marca puesta o quitada. Los espacios de los bordes quedan fuera de la marca (con "** hola**" el PDF no lo vería como negrita bien armada),
 * y la marca de bloque ("## ", "- ", "1. ") también: "## **Título**" es un título, "**## Título**" saldría con los símbolos a la vista.
 * `inicioReal` es falso cuando la selección empieza a media línea: ahí un "- " del principio es parte del texto, no una viñeta.
 */
function alternarEnLinea(linea: string, marca: string, inicioReal = true): string {
  const [, antes, bloque, medio, despues] = (inicioReal ? /^(\s*)((?:#{1,2} |- |\d{1,3}\. )?)(.*?)(\s*)$/ : /^(\s*)()(.*?)(\s*)$/).exec(linea)!
  if (!medio) return linea
  const envuelta = medio.length > marca.length * 2 && medio.startsWith(marca) && medio.endsWith(marca) && !(marca === '*' && medio.startsWith('**') && !medio.startsWith('***'))
  return `${antes}${bloque}${envuelta ? medio.slice(marca.length, -marca.length) : `${marca}${medio}${marca}`}${despues}`
}

function conMarca(texto: string, desde: number, hasta: number, marca: string): Edicion {
  // Sin selección: se deja el hueco listo para escribir ("texto" queda seleccionado), después de la marca de bloque si el cursor está sobre ella.
  if (desde === hasta) {
    const inicio = texto.lastIndexOf('\n', desde - 1) + 1
    const punto = Math.max(desde, inicio + (PREFIJO_DE_BLOQUE.exec(texto.slice(inicio))?.[0].length ?? 0))
    const relleno = 'texto'
    return { texto: texto.slice(0, punto) + marca + relleno + marca + texto.slice(punto), desde: punto + marca.length, hasta: punto + marca.length + relleno.length }
  }
  const seleccion = texto.slice(desde, hasta)
  // Marcas puestas justo afuera de la selección: se quitan (así el botón funciona como interruptor aunque se haya seleccionado solo la palabra).
  if (!seleccion.includes('\n')) {
    const antes = asteriscosAntes(texto, desde)
    const despues = asteriscosDespues(texto, hasta)
    const hay = marca === '**' ? antes >= 2 && despues >= 2 : antes % 2 === 1 && despues % 2 === 1
    if (hay) return { texto: texto.slice(0, desde - marca.length) + seleccion + texto.slice(hasta + marca.length), desde: desde - marca.length, hasta: hasta - marca.length }
  }
  const alInicio = desde === 0 || texto[desde - 1] === '\n'
  const nuevo = seleccion.split('\n').map((l, i) => alternarEnLinea(l, marca, i > 0 || alInicio)).join('\n')
  return { texto: texto.slice(0, desde) + nuevo + texto.slice(hasta), desde, hasta: desde + nuevo.length }
}

function conBloque(texto: string, desde: number, hasta: number, accion: 'titulo' | 'viñetas' | 'numerada'): Edicion {
  const inicio = texto.lastIndexOf('\n', desde - 1) + 1
  const finLinea = texto.indexOf('\n', hasta)
  const fin = finLinea === -1 ? texto.length : finLinea
  const lineas = texto.slice(inicio, fin).split('\n')
  const prefijo = (n: number) => (accion === 'titulo' ? '## ' : accion === 'viñetas' ? '- ' : `${n}. `)
  const yaTiene = (l: string) => (accion === 'titulo' ? l.startsWith('## ') : accion === 'viñetas' ? l.startsWith('- ') : /^\d{1,3}\. /.test(l))
  const conTexto = lineas.filter((l) => l.trim())
  // En un renglón vacío (el uso más natural: renglón nuevo, botón, escribir) se pone la marca y el cursor queda después de ella.
  if (conTexto.length === 0 && lineas.length === 1) return { texto: texto.slice(0, inicio) + prefijo(1) + texto.slice(fin), desde: inicio + prefijo(1).length, hasta: inicio + prefijo(1).length }
  const quitar = conTexto.length > 0 && conTexto.every(yaTiene) // todo ya lo tiene: el botón lo apaga
  let n = 0
  const nuevas = lineas.map((l) => {
    if (!l.trim()) return l
    const limpia = l.replace(PREFIJO_DE_BLOQUE, '')
    n++
    return quitar ? limpia : prefijo(n) + limpia
  })
  const nuevo = nuevas.join('\n')
  return { texto: texto.slice(0, inicio) + nuevo + texto.slice(fin), desde: inicio, hasta: inicio + nuevo.length }
}

export function aplicarFormato(texto: string, desde: number, hasta: number, accion: Accion): Edicion {
  const [d, h] = desde <= hasta ? [desde, hasta] : [hasta, desde]
  if (accion === 'negrita' || accion === 'cursiva') return conMarca(texto, d, h, MARCA[accion])
  return conBloque(texto, d, h, accion)
}
