// ¿La vista previa que se ve es el documento de hoy? Es el único permiso para descargar y enviar desde la pantalla (la prueba es vigente.check.mjs).
// Por qué importa: en otros presentadores, cambiar un interruptor después de armar el PDF deja Descargar y Enviar mandando el PDF anterior sin avisar.

/**
 * La vista previa vale solo si se armó con exactamente los datos que hay ahora (`armadaCon` es el mismo objeto que `ahora`: cualquier cambio de un interruptor,
 * del color, de una foto o de un anexo crea uno nuevo) y no queda ningún guardado en camino (lo que se ve ya está en la base, que es de donde se arma lo que se envía).
 */
export function vistaVigente(armadaCon: object | null, ahora: object | null, guardadosPendientes: number, esperandoLaBase = false): boolean {
  return armadaCon !== null && ahora !== null && armadaCon === ahora && guardadosPendientes === 0 && !esperandoLaBase
}
// `esperandoLaBase`: un guardado falló y todavía no se vuelve a leer lo que de verdad quedó guardado. Hasta entonces lo que se ve tiene un cambio que la base no tiene.

/**
 * ¿El plan cambió en otra ventana desde que esta pantalla armó su vista? Compara el estado y la versión del contenido que esta pantalla conoce con los de la base.
 * Por qué importa: con el mismo plan abierto en dos pestañas, la vieja seguía diciendo "Aprobado" y Descargar bajaba el documento ANTERIOR sin avisar.
 * Sin respuesta de la base (null) no se afirma nada.
 */
export function cambioEnOtraVentana(conocido: { estado: string; contenido_version: number }, base: { estado: string; contenido_version: number } | null): boolean {
  return base !== null && (base.estado !== conocido.estado || base.contenido_version !== conocido.contenido_version)
}
