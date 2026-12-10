// La rueda 360 a mano (regla): cada sector tiene dos estados y se enciende solo al agregar un hallazgo, pero también se puede encender o apagar tocándolo.
// Cómo conviven lo automático y lo manual (decisión del 17-nov-2026):
//  - Un sector que nadie tocó (manual vacío) sigue lo automático: se enciende con el hallazgo y se apaga al borrarlo. el sistema de referencia nunca la apaga sola; esa falla no se copia.
//  - Un sector tocado a mano manda (true = encendido, false = apagado) aunque cambien los hallazgos, hasta que se vuelva a tocar.
//  - Al tocarlo se pasa al estado contrario del que se ve. Si ese estado es el mismo que da lo automático, el sector se suelta (manual vacío) y vuelve a seguir los hallazgos.
// Lógica pura (la prueba es rueda.check.mjs); la pantalla, el PDF y la base usan estas mismas funciones y los mismos nombres de sector.
import { CATEGORIAS, type CategoriaId } from './mapa.ts'

/** Lo tocado a mano por sector. Un sector ausente o null = automático. */
export type ManualRueda = Partial<Record<CategoriaId, boolean | null>>
export type EstadoRueda = Record<CategoriaId, boolean>

/** La fila de `rueda_manual` (migración 0037) como lo tocado a mano; sin fila, todo automático. Un valor que no es verdadero o falso se toma como automático. */
export function manualDeFila(fila: Record<string, unknown> | null | undefined): ManualRueda {
  const m: ManualRueda = {}
  for (const k of CATEGORIAS) if (typeof fila?.[k.id] === 'boolean') m[k.id] = fila[k.id] as boolean
  return m
}

/** Lo que se ve y se imprime: lo tocado a mano manda; lo demás, lo automático. */
export function ruedaEfectiva(auto: EstadoRueda, manual: ManualRueda = {}): EstadoRueda {
  return Object.fromEntries(CATEGORIAS.map((k) => [k.id, typeof manual[k.id] === 'boolean' ? manual[k.id] : auto[k.id]])) as EstadoRueda
}

/** ¿Hay algún sector ENCENDIDO a mano? Solo eso hace salir la rueda del PDF sin hallazgos: un sector apagado a mano no afirma nada, y con todo en "Sin hallazgos" la rueda saldría vacía sin base. */
export const hayManual = (manual: ManualRueda = {}) => CATEGORIAS.some((k) => manual[k.id] === true)

/**
 * Tras agregar un hallazgo, los sectores apagados a mano que ese hallazgo enciende vuelven a automático (null): en el sistema de referencia cada alta vuelve a encender el sector (regla),
 * y apagarlo a mano no puede dejar callado un hallazgo nuevo. Los encendidos a mano y los apagados que el hallazgo no toca se quedan como están.
 * Devuelve el manual nuevo y los sectores soltados (los que hay que guardar).
 */
export function soltarApagadosPorAlta(manual: ManualRueda, enciendeElNuevo: EstadoRueda): { manual: ManualRueda; soltados: CategoriaId[] } {
  const soltados = CATEGORIAS.filter((k) => manual[k.id] === false && enciendeElNuevo[k.id]).map((k) => k.id)
  return { manual: { ...manual, ...Object.fromEntries(soltados.map((id) => [id, null])) }, soltados }
}

/** Lo que se guarda al tocar un sector: el estado contrario del que se ve, o null (automático) si ese estado es el que da lo automático. */
export function alternarSector(auto: EstadoRueda, manual: ManualRueda, id: CategoriaId): boolean | null {
  const nuevo = !ruedaEfectiva(auto, manual)[id]
  return nuevo === auto[id] ? null : nuevo
}
