// Asistente de crear plan: dos pasos (paciente y nombre) antes del diagnóstico.
// El nombre se propone con el paciente y la fecha; el botón sigue apagado hasta que falte nada, y se dice por qué.

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const

/** «Plan <paciente> <fecha>». La fecha es la del reloj de quien arma el plan, no UTC. */
export function nombreSugerido(paciente: string, fecha: Date): string {
  const nombre = paciente.trim().replace(/\s+/g, ' ')
  const dia = `${fecha.getDate()} ${MESES[fecha.getMonth()]} ${fecha.getFullYear()}`
  return nombre ? `Plan ${nombre} ${dia}` : `Plan ${dia}`
}

/** null si ya se puede seguir. El texto se muestra bajo el botón apagado. */
export function motivoPasoPaciente(hayPaciente: boolean): string | null {
  return hayPaciente ? null : 'Elija un paciente, o cree uno, para continuar.'
}

export function motivoPasoNombre(nombre: string): string | null {
  return nombre.trim() ? null : 'Escriba un nombre para el plan. Puede dejar el que sugerimos.'
}
