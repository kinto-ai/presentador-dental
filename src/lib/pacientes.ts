import { numeroWhatsapp } from './enviar.ts'

export type Paciente = {
  id: string
  clinica_id: string
  nombre: string
  cedula: string | null
  nacimiento: string | null
  telefono: string | null
  correo: string | null
  encargado_nombre: string | null
  encargado_cedula: string | null
  encargado_telefono: string | null
  encargado_correo: string | null
  consentimiento_firmado_en: string | null
  consentimiento_archivo: string | null
  /** Notas internas de la clínica: nunca salen en el documento, el correo ni el enlace del paciente. */
  notas: string | null
  /** Archivado = oculto en las listas y sin planes nuevos; nunca borrado. */
  archivado_en: string | null
  /** Eliminado = oculto en toda la app (la base lo guarda: lo recupera el administrador). La lista lo quita al llegar este cambio. */
  borrado_en?: string | null
}

export const MAX_NOTAS = 2000

const limpio = (v: string | null | undefined) => v?.trim() || null

/** A quién se le envía el plan y quién firma: el encargado si el paciente tiene uno (menores), si no, el paciente. */
export function destinatario(p: Pick<Paciente, 'nombre' | 'correo' | 'telefono' | 'encargado_nombre' | 'encargado_correo' | 'encargado_telefono'>) {
  const encargado = limpio(p.encargado_nombre)
  return encargado
    ? { nombre: encargado, correo: limpio(p.encargado_correo), telefono: limpio(p.encargado_telefono) }
    : { nombre: p.nombre, correo: limpio(p.correo), telefono: limpio(p.telefono) }
}

export function edadEnAnios(nacimiento: string | null, hoy = new Date()): number | null {
  if (!nacimiento) return null
  const [a, m, d] = nacimiento.split('-').map(Number)
  const cumplio = hoy.getMonth() + 1 > m || (hoy.getMonth() + 1 === m && hoy.getDate() >= d)
  return hoy.getFullYear() - a - (cumplio ? 0 : 1)
}

export const sinTildes = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Buscador de la lista: por cédula (con o sin guiones) solo si lo escrito es casi todo dígitos; si no, por nombre sin tildes ni mayúsculas, o por correo cuando la lista lo trae. */
export function coincide(p: Pick<Paciente, 'nombre' | 'cedula'> & { correo?: string | null }, consulta: string): boolean {
  const q = sinTildes(consulta.trim())
  if (!q) return true
  const compacta = q.replace(/[\s-]/g, '')
  const digitos = q.replace(/\D/g, '')
  const buscaCedula = digitos.length > 0 && digitos.length >= compacta.length * 0.8
  return sinTildes(p.nombre).includes(q) || sinTildes(p.correo ?? '').includes(q) || (buscaCedula && (p.cedula ?? '').replace(/\D/g, '').includes(digitos))
}

/** Texto del problema de un teléfono escrito en la ficha, o null si sirve (vacío también: el teléfono es opcional). */
export function revisarTelefono(t: string): string | null {
  if (!t.trim()) return null
  if (!/^[\d\s+\-().]+$/.test(t)) return 'Escriba el teléfono solo con números.'
  return numeroWhatsapp(t) ? null : 'El teléfono parece incompleto: 8 dígitos para Costa Rica, o + y el código del país.'
}

// --- Ficha con botón Guardar (bloque E) -------------------------------------------------------------------------------------

/** Campos que la ficha edita a mano. El consentimiento y el archivado se guardan aparte, con sus propios botones. */
export const CAMPOS_FICHA = ['nombre', 'cedula', 'nacimiento', 'telefono', 'correo', 'notas', 'encargado_nombre', 'encargado_cedula', 'encargado_telefono', 'encargado_correo'] as const
export type CampoFicha = (typeof CAMPOS_FICHA)[number]
/** Lo escrito en la ficha: siempre texto (un campo vacío es ''), nunca null. */
export type Borrador = Record<CampoFicha, string>
export type ErroresFicha = Partial<Record<CampoFicha, string>>

export const aBorrador = (p: Pick<Paciente, CampoFicha>): Borrador =>
  Object.fromEntries(CAMPOS_FICHA.map((c) => [c, p[c] ?? ''])) as Borrador

/** ¿Hay algo escrito distinto de lo guardado? Los espacios de los bordes no cuentan (se limpian al guardar). */
export const hayCambios = (guardado: Borrador, escrito: Borrador): boolean => CAMPOS_FICHA.some((c) => escrito[c].trim() !== guardado[c].trim())

export const revisarCorreo = (v: string): string | null => (/^\S+@\S+\.\S+$/.test(v) ? null : 'Revise el correo: parece incompleto.')

/** Errores al tocar Guardar. Solo el nombre es obligatorio; el formato de teléfono y correo se revisa únicamente si hay algo escrito. */
export function revisarBorrador(b: Borrador): ErroresFicha {
  const e: ErroresFicha = {}
  if (!b.nombre.trim()) e.nombre = 'Escriba el nombre del paciente.'
  for (const c of ['telefono', 'encargado_telefono'] as const) { const m = revisarTelefono(b[c]); if (m) e[c] = m }
  for (const c of ['correo', 'encargado_correo'] as const) { const t = b[c].trim(); const m = t ? revisarCorreo(t) : null; if (m) e[c] = m }
  if (b.notas.length > MAX_NOTAS) e.notas = `Las notas pueden tener hasta ${MAX_NOTAS} letras.`
  return e
}

/** Solo los campos que cambiaron (vacío = null): así no se pisa lo que otra persona editó en otros campos. */
export function cambiosParaGuardar(guardado: Borrador, escrito: Borrador): Partial<Record<CampoFicha, string | null>> {
  const r: Partial<Record<CampoFicha, string | null>> = {}
  for (const c of CAMPOS_FICHA) if (escrito[c].trim() !== guardado[c].trim()) r[c] = escrito[c].trim() || null
  return r
}

// --- Lista ------------------------------------------------------------------------------------------------------------------

/** Espera del buscador de el sistema de referencia (regla: `debounce = 400`). */
export const ESPERA_BUSQUEDA_MS = 400

/** Ejecuta solo la última acción programada, tras `ms` sin que se programe otra. */
export function crearEspera(ms: number) {
  let reloj: ReturnType<typeof setTimeout> | undefined
  return {
    programar(fn: () => void) { clearTimeout(reloj); reloj = setTimeout(fn, ms) },
    cancelar() { clearTimeout(reloj) },
  }
}

/** Nombre ascendente sin distinguir mayúsculas ni tildes (regla); no cambia el arreglo recibido. */
export const ordenarPorNombre = <T extends { nombre: string }>(lista: T[]): T[] =>
  [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))

// --- Lista y ficha comparten pantalla: la ficha avisa y la lista mezcla -----------------------------------------------------

export const EVENTO_PACIENTE = 'paciente-cambiado'
export type CambioPaciente = { id: string; cambios: Partial<Paciente> }

/** La ficha avisa a la lista de cada cambio guardado (guardar, archivar o reactivar, consentimiento). */
export const avisarPacienteCambiado = (id: string, cambios: Partial<Paciente>) =>
  window.dispatchEvent(new CustomEvent<CambioPaciente>(EVENTO_PACIENTE, { detail: { id, cambios } }))

/**
 * Mezcla un cambio en la copia local de la lista. Con `nuevo` (recién creado) lo agrega y queda ordenado; sin él, mezcla `cambios`
 * en el paciente con ese id (si no está, no hace nada). Activos y archivados se separan al dibujar, así que el filtro puesto se respeta.
 */
export function mezclarPaciente<P extends { id: string; nombre: string }>(lista: P[], id: string, cambios: Partial<P>, nuevo?: P): P[] {
  if (nuevo) return ordenarPorNombre([...lista.filter((p) => p.id !== nuevo.id), nuevo])
  if (!lista.some((p) => p.id === id)) return lista
  if ((cambios as { borrado_en?: string | null }).borrado_en) return lista.filter((p) => p.id !== id)
  const mezclada = lista.map((p) => (p.id === id ? { ...p, ...cambios } : p))
  return 'nombre' in cambios ? ordenarPorNombre(mezclada) : mezclada
}

export const AVISO_PACIENTE_ACTUALIZADO = 'Paciente actualizado'

/** Guardar en la ficha de un paciente que ya existe no se apaga nunca, salvo mientras guarda (regla; vivo, Pacientes). */
export const guardarDesactivado = ({ guardando }: { guardando: boolean }): boolean => guardando

/** Guardar en "Nuevo paciente" está gris hasta escribir el nombre (revisión, tercera pasada). */
export const crearDesactivado = ({ nombre, creando }: { nombre: string; creando: boolean }): boolean => creando || !nombre.trim()
export const faltaParaCrear = (nombre: string): string | null => (nombre.trim() ? null : 'Falta: el nombre')

/** Primer campo con error en el orden de la pantalla (no en el orden en que se revisaron). */
export const primerCampoConError = (e: ErroresFicha): CampoFicha | undefined => CAMPOS_FICHA.find((c) => e[c])

/** Si la ficha ya se cerró o se cambió de paciente, el aviso nombra al paciente para que no parezca del que está abierto. */
export const mensajeFalloGuardado = (nombre: string, fichaAbierta: boolean) =>
  fichaAbierta ? 'No se pudo guardar. Revise su internet e intente de nuevo.' : `No se pudo guardar a ${nombre.trim() || 'el paciente'}. Revise su internet e intente de nuevo.`
export const avisoActualizado = (nombre: string, fichaAbierta: boolean) => (fichaAbierta ? AVISO_PACIENTE_ACTUALIZADO : `${AVISO_PACIENTE_ACTUALIZADO}: ${nombre.trim()}`)
