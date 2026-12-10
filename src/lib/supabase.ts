// Regla de lecturas: las políticas no filtran borrado_en, así que toda consulta de la app lleva .is('borrado_en', null) (nada se borra de verdad).
import { createClient } from '@supabase/supabase-js'
import { enlaceConToken, llegadaPorEnlace } from './invitacion'

// Solo la clave publicable: lo que ve cada persona lo decide la base (políticas por clínica), no esta clave.
const url = import.meta.env.VITE_SUPABASE_URL
const clave = import.meta.env.VITE_SUPABASE_CLAVE_PUBLICA
if (!url || !clave) throw new Error('Falta VITE_SUPABASE_URL o VITE_SUPABASE_CLAVE_PUBLICA (copie .env.example a .env)')

/** Cómo llegó la persona (enlace de invitación, enlace vencido o normal). Se lee antes de crear el cliente: Auth borra el # al arrancar. */
export const llegada = llegadaPorEnlace(window.location.hash)

/** Enlace con token_hash en la dirección (correos nuevos): la pantalla pide "Continuar" antes de verificarlo. */
export const enlaceToken = enlaceConToken(window.location.search)

export const supabase = createClient(url, clave)
