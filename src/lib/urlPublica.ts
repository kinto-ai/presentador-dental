/** Dirección con la que se arma el enlace del paciente (/p/:token): la de la página pública de la clínica (VITE_URL_PUBLICA) o, si no hay, la de quien envía. */
export const URL_PUBLICA: string = ((import.meta.env.VITE_URL_PUBLICA as string | undefined)?.trim() || window.location.origin).replace(/\/+$/, '')
