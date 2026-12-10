/** Código del enlace público: 32 bytes al azar en base64url (43 caracteres, sin relleno). Imposible de adivinar. */
export function crearToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
