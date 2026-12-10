// Qué trae la dirección cuando alguien llega desde el enlace del correo de invitación o de recuperar contraseña. Auth deja la sesión en el # (#access_token=...&type=invite o type=recovery)
// y lo borra apenas arranca, por eso se lee ANTES de crear el cliente (lib/supabase.ts) y se guarda.
/** Las dos traen sesión sin contraseña nueva: se muestra "Elija su contraseña". */
export type Llegada = 'invitacion' | 'vencida' | null

export function llegadaPorEnlace(hash: string): Llegada {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  if (p.get('error_code') === 'otp_expired' || p.get('error') === 'access_denied') return 'vencida'
  return (p.get('type') === 'invite' || p.get('type') === 'recovery') && p.has('access_token') ? 'invitacion' : null
}

/** Enlace nuevo del correo: ?token_hash=...&type=invite|recovery (apunta a la app, no a la base). Se lee de la dirección; NO se verifica solo al cargar,
 *  porque los lectores de correo que abren los enlaces gastarían el de un solo uso: la persona toca "Continuar" y recién ahí se verifica. */
export type EnlaceConToken = { tokenHash: string; tipo: 'invite' | 'recovery' } | null

export function enlaceConToken(search: string): EnlaceConToken {
  const p = new URLSearchParams(search)
  const tokenHash = p.get('token_hash')
  const tipo = p.get('type')
  return tokenHash && (tipo === 'invite' || tipo === 'recovery') ? { tokenHash, tipo } : null
}

/** Contraseña propia: la pantalla pide 8 o más; Auth puede exigir más y lo dice aparte. */
export const claveValida = (c: string): string | null => (c.length < 8 ? 'Use al menos 8 letras o números.' : null)
