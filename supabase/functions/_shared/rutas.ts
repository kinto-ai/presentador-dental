// Forma exacta de la ruta del PDF de un presupuesto en Storage. La repiten la base (check de planes) y la función pública antes de firmar con la llave de servicio:
// una ruta con ".." se normalizaría a otro archivo (otra clínica, otro plan).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function rutaPdfValida(ruta: unknown, clinicaId: string, planId: string): ruta is string {
  if (typeof ruta !== 'string' || !UUID.test(clinicaId) || !UUID.test(planId) || ruta.includes('..')) return false
  return new RegExp(`^${clinicaId}/presupuestos/${planId}/v[0-9]+(-[0-9]+)?\\.pdf$`).test(ruta)
}
