// Los pocos elementos de markdown que usan los textos impresos (consentimientos, opciones de pago y los documentos que la clínica escribe en Documentos):
// títulos, párrafos, listas con viñetas y numeradas, la nota de borrador y **negrita** o *cursiva*. El editor de Documentos escribe exactamente esto.
export type Bloque = { tipo: 'h1' | 'h2' | 'p' | 'li' | 'ol' | 'nota'; texto: string; /** Solo en 'ol': el número tal como se escribió. */ numero?: number }

export function bloques(md: string): Bloque[] {
  const lista: Bloque[] = []
  let parrafo: string[] = []
  const cerrar = () => {
    if (parrafo.length) lista.push({ tipo: 'p', texto: parrafo.join('\n') })
    parrafo = []
  }
  for (const linea of md.split('\n')) {
    // **## Título**, *- ítem* y **1. Uno**: la marca de bloque queda afuera y la de formato adentro (lo que la barra escribe y el papel lee igual que la vista previa).
    const l = linea.replace(/^(\*{1,3})(#{1,2} |- |\d{1,3}\. )([^*]*)\1\s*$/, '$2$1$3$1')
    const numerada = /^(\d{1,3})\. (.*)$/.exec(l)
    if (!l.trim()) cerrar()
    else if (l.startsWith('## ')) { cerrar(); lista.push({ tipo: 'h2', texto: l.slice(3).trim() }) }
    else if (l.startsWith('# ')) { cerrar(); lista.push({ tipo: 'h1', texto: l.slice(2).trim() }) }
    else if (l.startsWith('> ')) { cerrar(); lista.push({ tipo: 'nota', texto: l.slice(2).trim() }) }
    else if (l.startsWith('- ')) { cerrar(); lista.push({ tipo: 'li', texto: l.slice(2).trim() }) }
    else if (numerada) { cerrar(); lista.push({ tipo: 'ol', texto: numerada[2].trim(), numero: Number(numerada[1]) }) }
    else parrafo.push(l)
  }
  cerrar()
  return lista
}

export type Parte = { t: string; negrita?: boolean; cursiva?: boolean }

/**
 * Una línea partida en trozos normales, en negrita y en cursiva. La negrita con cursiva (***así***) y una cursiva dentro de una negrita (**a *b* c**) salen en
 * negrita y sin asteriscos: la letra del documento no trae una versión que sea las dos cosas a la vez, y pedirla rompería el PDF; así el documento y la vista previa
 * de Documentos muestran lo mismo.
 */
export function partes(linea: string): Parte[] {
  return linea.split(/(\*\*\*.+?\*\*\*|\*\*.+?\*\*|\*[^*]+\*)/g).filter(Boolean).map((p): Parte =>
    p.startsWith('***') && p.length > 6 ? { t: p.slice(3, -3).replace(/\*/g, ''), negrita: true }
      : p.startsWith('**') && p.length > 4 ? { t: p.slice(2, -2).replace(/\*/g, ''), negrita: true }
        : p.startsWith('*') && p.length > 2 && !p.startsWith('**') ? { t: p.slice(1, -1), cursiva: true } : { t: p },
  )
}

/** Una línea sin sus marcas de formato: lo que se imprime en un título, que ya va en negrita. */
export const sinMarcas = (linea: string) => partes(linea).map((p) => p.t).join('')
