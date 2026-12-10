// Lógica del "guardado al salir del campo", separada de React para poder probarla: lo escrito nunca se pierde si el guardado falla.
export const MENSAJE_FALLO = 'No se guardó. Revise su internet; se reintenta al salir del campo.'
import { nombreParaEtiqueta, traeCentavos } from '../../supabase/functions/_shared/moneda.ts'
export const MAX_PRECIO = 999_999_999
export const MENSAJE_NEGATIVO = 'No se permiten montos negativos.'

/** Deja solo dígitos y dice si había un "-" antes del primer dígito: "-5000" no puede guardarse como 5000 en silencio. */
export const MENSAJE_CENTAVOS = 'Escriba el monto sin centavos.'

/** El problema de lo escrito en un campo de monto (un "-" o centavos con una moneda que no es colones), o null. Los montos son enteros en toda la app. */
export function problemaDeMonto(escrito: string, moneda?: string): string | null {
  if (/^\D*-/.test(escrito)) return MENSAJE_NEGATIVO
  return traeCentavos(escrito, moneda) ? MENSAJE_CENTAVOS : null
}

/** `negativo` quiere decir "no se puede guardar así" (un "-" o centavos); el mensaje sale de `problemaDeMonto(texto)`. */
export function limpiarMonto(escrito: string, moneda?: string): { texto: string; negativo: boolean } {
  const problema = problemaDeMonto(escrito, moneda)
  // El "-" (o el separador de los centavos) se deja a la vista: si se borrara, al teclear "-5000" el signo desaparecería y se guardaría 5000 sin aviso.
  const texto = problema === MENSAJE_CENTAVOS ? escrito.replace(/[^\d.,]/g, '') : (problema ? '-' : '') + escrito.replace(/\D/g, '')
  return { texto, negativo: problema !== null }
}

export type Salida = {
  /** sin-cambio: nada que guardar; invalido: no pasó la validación; guardado: listo; fallo: no se pudo, se reintenta en la próxima salida. */
  tipo: 'sin-cambio' | 'invalido' | 'guardado' | 'fallo'
  /** El texto que debe quedar en el campo: siempre lo escrito (limpio), nunca el valor viejo. */
  texto: string
  error: string
}

async function intentar(guardar: () => Promise<boolean>): Promise<boolean> {
  try { return await guardar() } catch { return false }
}

export async function salirDelCampo(o: {
  texto: string
  /** Lo último que se sabe guardado. */
  valor: string | null
  requerido?: boolean
  validar?: (texto: string) => string | null
  onGuardar: (nuevo: string | null) => Promise<boolean>
}): Promise<Salida> {
  const nuevo = o.texto.trim()
  if (nuevo === (o.valor ?? '')) return { tipo: 'sin-cambio', texto: nuevo, error: '' }
  const problema = o.requerido && !nuevo ? 'Este dato es obligatorio.' : nuevo && o.validar ? o.validar(nuevo) : null
  if (problema) return { tipo: 'invalido', texto: nuevo, error: problema }
  return (await intentar(() => o.onGuardar(nuevo || null)))
    ? { tipo: 'guardado', texto: nuevo, error: '' }
    : { tipo: 'fallo', texto: nuevo, error: MENSAJE_FALLO }
}

/** Igual para el precio (o una cantidad): `texto` son solo dígitos. `minimo` es el menor valor que vale (0 si no se dice). */
export async function salirDelPrecio(o: { texto: string; valor: number; minimo?: number; onGuardar: (n: number) => Promise<boolean> }): Promise<Pick<Salida, 'tipo' | 'error'>> {
  if (o.texto === '') return { tipo: 'invalido', error: `Escriba el precio en ${nombreParaEtiqueta()}.` }
  const n = Number(o.texto)
  if (n > MAX_PRECIO) return { tipo: 'invalido', error: 'Ese precio es demasiado alto.' }
  if (n < (o.minimo ?? 0)) return { tipo: 'invalido', error: `Escriba ${o.minimo} o más.` }
  if (n === o.valor) return { tipo: 'sin-cambio', error: '' }
  return (await intentar(() => o.onGuardar(n))) ? { tipo: 'guardado', error: '' } : { tipo: 'fallo', error: MENSAJE_FALLO }
}

/**
 * Un guardado a la vez por campo. Si se sale del campo mientras otro guardado responde, no se lanza uno encima (no pisa ni guarda
 * el valor viejo): se anota y, al terminar, se revisa de nuevo con lo último escrito (`fn` debe leer el estado actual, no uno viejo).
 */
export function crearCerrojo() {
  let ocupado = false
  let repetir = false
  return {
    async correr(fn: () => Promise<void>): Promise<void> {
      if (ocupado) { repetir = true; return }
      ocupado = true
      try {
        do { repetir = false; await fn() } while (repetir)
      } finally { ocupado = false }
    },
  }
}

// Aviso antes de salir: los campos con un guardado fallido (o un dato que no pasó la validación) se anotan aquí; si queda alguno, la
// pantalla pregunta antes de cerrarse o de cambiar de ruta, porque lo escrito solo existe en ella.
export const MENSAJE_SALIR = 'Hay datos que no se guardaron. Si sale ahora se pierden. ¿Salir de todos modos?'
const conFallo = new Set<object>()
export const marcarFallo = (campo: object) => { conFallo.add(campo) }
export const quitarFallo = (campo: object) => { conFallo.delete(campo) }
export const hayFallos = () => conFallo.size > 0

/** ¿Queda algo sin guardar en este campo tras salir de él? Un fallo o un dato que no pasó la validación sí; guardar bien o no tener cambios, no. */
export const pendienteTrasSalir = (tipo: Salida['tipo']) => tipo === 'fallo' || tipo === 'invalido'

/** Al escribir, lo pendiente sigue pendiente (aunque el mensaje rojo se borre) hasta que el texto vuelve a ser igual a lo guardado. */
export const pendienteTrasEscribir = (pendiente: boolean, texto: string, guardado: string | null) => pendiente && texto.trim() !== (guardado ?? '')
