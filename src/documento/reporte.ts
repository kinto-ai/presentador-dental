import { monedaActiva } from '../../supabase/functions/_shared/moneda.ts'
// Lo que la clínica decide sobre el documento de CADA plan: qué entra (interruptores), el color y la página de fotos. Lógica pura (la prueba es reporte.check.mjs).
// Un plan sin nada guardado sale igual que antes de esta función: todo prendido, el color de la clínica y sin página de fotos.

export const INTERRUPTORES = [
  { id: 'rueda', paso: 1, titulo: 'Rueda del diagnóstico', ayuda: 'El dibujo de ocho zonas de la portada.' },
  { id: 'tres_dentaduras', paso: 1, titulo: 'Las tres dentaduras', ayuda: 'Una sana, la del paciente hoy y cómo quedaría.' },
  { id: 'diagnostico', paso: 1, titulo: 'Diagnóstico', ayuda: 'Su situación hoy, la tabla de hallazgos y su explicación.' },
  { id: 'descripciones', paso: 2, titulo: 'Qué es cada tratamiento', ayuda: 'La explicación de cada tratamiento del plan.' },
  { id: 'fechas', paso: 2, titulo: 'Fechas de realización', ayuda: 'Las fechas que puso en cada tratamiento.' },
  { id: 'precios', paso: 2, titulo: 'Precios', ayuda: 'Apagado, el documento no lleva ningún monto.' },
  { id: 'precios_items', paso: 2, titulo: 'Precio de cada tratamiento', ayuda: '', hijo: true },
  { id: 'precios_fases', paso: 2, titulo: 'Subtotal de cada etapa', ayuda: '', hijo: true },
  { id: 'precio_total', paso: 2, titulo: 'Total del plan', ayuda: '', hijo: true },
] as const
export type IdInterruptor = (typeof INTERRUPTORES)[number]['id']
export type Opciones = Record<IdInterruptor, boolean>

/** Lo guardado en el plan (jsonb) más los valores de siempre: lo que falta o no es verdadero/falso se toma como prendido, así un plan viejo no cambia. */
export function opcionesDe(guardado: unknown): Opciones {
  const g = guardado && typeof guardado === 'object' && !Array.isArray(guardado) ? (guardado as Record<string, unknown>) : {}
  return Object.fromEntries(INTERRUPTORES.map(({ id }) => [id, typeof g[id] === 'boolean' ? g[id] : true])) as Opciones
}

/** Qué montos salen. El interruptor general apaga todos; los tres de abajo apagan cada parte por separado. Los anexos hablan del total (contado, cuotas, {{monto_total}}): salen con montos solo si el general y el total están prendidos. */
export function montosVisibles(o: Opciones) {
  return { anexos: o.precios && o.precio_total, items: o.precios && o.precios_items, fases: o.precios && o.precios_fases, total: o.precios && o.precio_total }
}

// ── Color ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Diez colores fijos, todos con contraste AA contra blanco (la prueba lo vigila) para que los títulos se lean al imprimir. El color libre va aparte. */
export const PALETA = [
  { nombre: 'Turquesa', hex: '#0F7C82' }, { nombre: 'Azul', hex: '#1D5BBF' }, { nombre: 'Azul noche', hex: '#1F3A6E' }, { nombre: 'Morado', hex: '#6A3FA0' },
  { nombre: 'Vino', hex: '#8C2342' }, { nombre: 'Rojo', hex: '#B3302A' }, { nombre: 'Naranja', hex: '#B04F00' }, { nombre: 'Café', hex: '#7A4B2A' },
  { nombre: 'Verde', hex: '#2F7A4C' }, { nombre: 'Pizarra', hex: '#4A5560' },
] as const
export const esHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c)
export const colorGuardable = (c: unknown): string | null => (esHex(c) ? c.toUpperCase() : null)

// ── Página de fotos ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** `leyenda`: lo que se imprime bajo la foto si nadie escribió otra cosa (null = nada). `etiqueta` es el nombre de la casilla en pantalla. */
export const FORMATOS_FOTOS = [
  { id: 'tres_columna', nombre: 'Tres fotos en columna', ayuda: 'Una debajo de otra, cada una con su descripción.', casillas: [1, 2, 3].map((n) => ({ etiqueta: `Foto ${n}`, leyenda: null as string | null })) },
  { id: 'seis_dos_columnas', nombre: 'Seis fotos en dos columnas', ayuda: 'Tres filas de dos, cada una con su descripción.', casillas: [1, 2, 3, 4, 5, 6].map((n) => ({ etiqueta: `Foto ${n}`, leyenda: null as string | null })) },
  { id: 'juego_clinico', nombre: 'Juego clínico', ayuda: 'Tres retratos, oclusal superior e inferior y dos fotos de sonrisa.',
    casillas: ['Retrato de frente', 'Retrato sonriendo', 'Retrato de perfil', 'Oclusal superior', 'Oclusal inferior', 'Sonrisa de frente', 'Sonrisa de lado'].map((t) => ({ etiqueta: t, leyenda: t as string | null })) },
  { id: 'diseno_sonrisa', nombre: 'Diseño de sonrisa', ayuda: 'El antes y el después con el diseño, en retrato y en sonrisa.',
    casillas: ['Retrato antes', 'Retrato con el diseño', 'Sonrisa antes', 'Sonrisa con el diseño'].map((t) => ({ etiqueta: t, leyenda: t as string | null })),
    nota: 'Las imágenes con el diseño son una simulación: el resultado final puede variar.' },
] as const
export type FormatoFotos = (typeof FORMATOS_FOTOS)[number]['id']
export const formatoDe = (id: unknown) => FORMATOS_FOTOS.find((f) => f.id === id) ?? null
export const TITULO_FOTOS = 'Fotos del paciente'

export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_FOTO_ORIGINAL = 20 * 1024 * 1024 // la de un celular pesa varios MB; se reduce antes de subir
export const LADO_MAYOR_FOTO = 1600
/** El tamaño al que se reduce una foto: el lado mayor queda en 1600 px y nunca se agranda. Enteros, mínimo 1. */
export function tamanoReducido(ancho: number, alto: number, lado = LADO_MAYOR_FOTO) {
  const f = Math.min(1, lado / Math.max(ancho, alto))
  return { ancho: Math.max(1, Math.round(ancho * f)), alto: Math.max(1, Math.round(alto * f)) }
}

export type CasillaFoto = { id: string; ruta: string; dato: string; descripcion: string | null }
export const MAX_CASILLAS = 7
/** `formato` null = sin página de fotos. Las fotos se guardan por casilla aunque se cambie de formato; solo salen las casillas que el formato elegido tiene. */
export type FotosDocumento = { formato: FormatoFotos | null; titulo: string; casillas: (CasillaFoto | null)[] }
export type ReporteDocumento = { opciones: Opciones; /** Color de este plan; null = el de la clínica. */ color: string | null; fotos: FotosDocumento }

export const REPORTE_POR_DEFECTO: ReporteDocumento = { opciones: opcionesDe({}), color: null, fotos: { formato: null, titulo: TITULO_FOTOS, casillas: Array(MAX_CASILLAS).fill(null) } }
/** El reporte de unos datos que tal vez no lo traen (los de antes de esta función). */
export const reporteDe = (d: { reporte?: ReporteDocumento }): ReporteDocumento => d.reporte ?? REPORTE_POR_DEFECTO
/** Las fotos que de verdad salen: las casillas del formato elegido (ninguna si no hay formato). */
export const fotosQueSalen = (f: FotosDocumento) => { const fm = formatoDe(f.formato); return fm ? f.casillas.slice(0, fm.casillas.length) : [] }
/** La página de fotos solo sale con al menos una foto: sin fotos no hay página, aunque ya se haya elegido el formato. */
export const hayPaginaDeFotos = (f: FotosDocumento) => fotosQueSalen(f).some(Boolean)

/** De las filas del plan al reporte. `fotos` ya trae cada foto como dato (data:). */
export function armarReporte(plan: { reporte?: unknown; color_documento?: string | null; fotos_formato?: string | null; fotos_titulo?: string | null }, fotos: (CasillaFoto & { casilla: number })[] = []): ReporteDocumento {
  return {
    opciones: opcionesDe(plan.reporte),
    color: colorGuardable(plan.color_documento),
    fotos: {
      formato: formatoDe(plan.fotos_formato)?.id ?? null,
      titulo: plan.fotos_titulo?.trim() || TITULO_FOTOS,
      casillas: Array.from({ length: MAX_CASILLAS }, (_, n) => { const f = fotos.find((x) => x.casilla === n); return f ? { id: f.id, ruta: f.ruta, dato: f.dato, descripcion: f.descripcion?.trim() || null } : null }),
    },
  }
}

/** ¿Este texto parece traer un monto escrito a mano? (₡, $, €, £, el código de la moneda de la clínica, colón o colones, dólar o dólares, euro). Solo sirve para avisar: no borra nada. */
export const traeMonto = (t: string | null | undefined, moneda: string = monedaActiva()) => !!t && (/₡|\$|€|£|\bCRC\b|colon(?:es)?\b|colón|dólar|\beuros?\b/i.test(t) || new RegExp(`\\b${moneda}\\b`, 'i').test(t))

/** Dónde hay montos escritos a mano que seguirían saliendo con los precios apagados: anexos elegidos (el de pago no sale sin precios), notas de cada línea y descripciones de etapa. */
export function montosEscritosAMano(d: { anexos: { clave: string | null; titulo: string; texto: string; elegido: boolean }[]; items: { nombre: string; nota: string | null }[]; etapas: { nombre: string; descripcion: string | null }[] }): string[] {
  return [
    ...d.anexos.filter((a) => a.elegido && a.clave !== 'opciones-pago' && traeMonto(a.texto)).map((a) => `el anexo «${a.titulo}»`),
    ...d.items.filter((i) => traeMonto(i.nota)).map((i) => `la nota de «${i.nombre}»`),
    ...d.etapas.filter((e) => traeMonto(e.descripcion)).map((e) => `la descripción de la etapa «${e.nombre}»`),
  ]
}
