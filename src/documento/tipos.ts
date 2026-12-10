// Todo lo que lleva el PDF del presupuesto, ya reunido. Presupuesto.tsx solo dibuja esto (no consulta nada); datos.ts lo arma desde la base.
import type { Opcion } from '../dentadura/mapa'
import type { Descuento, Etapa, Item } from '../lib/totales'
import type { ReporteDocumento } from './reporte'
import type { ManualRueda } from '../dentadura/rueda'

/**
 * Un tratamiento del plan con lo que el paciente lee: su nombre al momento de agregarlo, los dientes, el texto explicativo del catálogo
 * (una línea libre no tiene) y la nota de esa línea. El descuento de la línea viaja dentro de `Item`.
 */
export type ItemDocumento = Item & { nombre: string; dientes: number[]; texto: string | null; nota: string | null; /** Clave fija de dibujo de la línea (la que guardó al agregarse); sin ella el dibujo busca por nombre. */ dibujo: string | null
  /** Cuándo se haría este tratamiento ('AAAA-MM-DD'); null = no sale nada. */
  fecha: string | null }
export type EtapaDocumento = Etapa & { descripcion: string | null }

/** Un ítem del diagnóstico. `dibujo` es la clave fija del catálogo; `opcion` lo que se eligió (grado, estado o ubicación), o null si no se marcó nada: nunca se inventa. */
export type DiagnosticoDocumento = {
  nombre: string; nombreLibre: string | null; texto: string | null; dientes: number[]; caras: string[]; observaciones: string | null
  dibujo: string | null; opcion: Opcion | null; orden: number
}

/** Una cosa marcada en la sección de ortodoncia. `clave` dice qué dibujo lleva (si tiene). */
export type HallazgoOrtodoncia = { clave: string; titulo: string; texto: string | null }

export type DatosPresupuesto = {
  clinica: { /** Opcional: con ella, las imágenes de los documentos se exigen de esta clínica (armar.ts debería llenarla). */ id?: string; nombre: string; direccion: string | null; telefonos: string | null; correo: string | null; color: string | null; logo: string | null; textoImpuestos: string | null; hoja: 'carta' | 'a4'
    /** Cómo se numeran los dientes y en qué moneda se escriben los montos de esta clínica (Preferencias). Sin ellos: FDI y colones. */
    nomenclatura?: string; moneda?: string }
  profesional: { nombre: string; codigo: string | null }
  paciente: { nombre: string; cedula: string | null }
  /** Persona que recibe el plan y firma cuando el paciente es menor; si es adulto, null. */
  encargado: { nombre: string; cedula: string | null } | null
  plan: { nombre: string; numero: string | null; fecha: Date; vencimiento: Date; /** Rótulo que acompaña al total; null = "Total". */ textoTotal: string | null }
  /** En el orden que dejó la asistente. `nombre` es el del catálogo (con él se busca el respaldo del dibujo); lo que se muestra es `nombreLibre ?? nombre`. */
  hallazgos: DiagnosticoDocumento[]
  ortodoncia: { clase: 'I' | 'II' | 'III' | null; hallazgos: HallazgoOrtodoncia[]; observaciones: string | null } | null
  etapas: EtapaDocumento[]
  items: ItemDocumento[]
  descuentoPlan: Descuento
  /** Los anexos vigentes de la clínica, en orden; `elegido` dice cuáles lleva este envío. */
  anexos: AnexoDocumento[]
  /** Lo que se decidió sobre el documento de este plan: qué entra, el color y la página de fotos (reporte.ts). */
  reporte: ReporteDocumento
  /** Los sectores de la rueda 360 que la clínica encendió o apagó a mano (dentadura/rueda.ts); vacío = todo automático. */
  ruedaManual?: ManualRueda
}

/** Un anexo de la clínica (tabla `anexos`). `clave` solo la tienen los de fábrica y dice cómo se arman; los propios van con clave null. */
export type AnexoDocumento = { id: string; clave: string | null; titulo: string; texto: string; elegido: boolean
  /** Las imágenes del documento ya traídas del almacenamiento, por su ruta (documento/imagenes.ts, conImagenes). Sin la imagen de una ruta, el PDF deja su lugar sin dibujar. */
  imagenes?: Record<string, ImagenDocumento> }
/** Una imagen del documento lista para el PDF: el archivo como `data:` y su tamaño real en puntos de imagen (para no estirarla ni pasarse de la hoja). */
export type ImagenDocumento = { dato: string; ancho: number; alto: number }
