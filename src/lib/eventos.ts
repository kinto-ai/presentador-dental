// El historial de un plan (tabla plan_eventos): las líneas que muestra "Seguimiento". Puro (sin Supabase) para probarlo desde Node.

export type Evento = { tipo: string; creado_en: string; detalle: string | null; usuario_id: string | null }
export type LineaHistorial = { texto: string; fecha: string }

const BOTON: Record<string, string> = { paciente_acepta: 'Acepto', paciente_dudas: 'Tengo dudas', paciente_agendar: 'Quiero agendar' }
const ESTADO: Record<string, string> = { aceptado: 'Aceptado', rechazado: 'Rechazado' }

/** Del más nuevo al más viejo. Las aperturas del enlace pueden ser muchas: se muestran solo la primera y la última vez. `nombres`: id de usuario -> nombre. */
export function armarHistorial(eventos: Evento[], nombres: Record<string, string>): LineaHistorial[] {
  const lineas: LineaHistorial[] = []
  const aperturas = eventos.filter((e) => e.tipo === 'abierto').map((e) => e.creado_en).sort()
  if (aperturas.length === 1) lineas.push({ texto: 'Abierto desde el enlace', fecha: aperturas[0] })
  else if (aperturas.length > 1) lineas.push({ texto: 'Abierto desde el enlace (primera vez)', fecha: aperturas[0] }, { texto: 'Abierto desde el enlace (última vez)', fecha: aperturas[aperturas.length - 1] })
  for (const e of eventos) {
    if (e.tipo === 'envio_correo') lineas.push({ texto: 'Enviado por correo', fecha: e.creado_en })
    else if (e.tipo === 'envio_whatsapp') lineas.push({ texto: 'Enviado por WhatsApp', fecha: e.creado_en })
    else if (BOTON[e.tipo]) lineas.push({ texto: `El paciente tocó: ${BOTON[e.tipo]}`, fecha: e.creado_en })
    else if (e.tipo === 'estado_corregido') {
      const quien = e.usuario_id ? nombres[e.usuario_id] : null
      lineas.push({ texto: `Vuelto a Enviado (estaba ${ESTADO[e.detalle ?? ''] ?? e.detalle ?? 'otro estado'})${quien ? ` por ${quien}` : ''}`, fecha: e.creado_en })
    }
  }
  return lineas.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))
}
