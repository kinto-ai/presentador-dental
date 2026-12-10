// El texto de fábrica de cada documento con clave: lo que cargan las migraciones 0021 y 0030 en cada clínica y a lo que vuelve "Volver al texto de fábrica".
// También es el respaldo de la sección Condiciones si la clínica borra esas opciones del anexo de pago. Los archivos de src/contenido/ los copia scripts/cargar-catalogo.mjs
// desde contenido/ (la fuente); la prueba src/documento/anexos.check.mjs vigila que sigan idénticos.
import consentimiento from '../contenido/consentimiento-ortodoncia.md?raw'
import pago from '../contenido/opciones-pago.md?raw'
import aviso from '../contenido/aviso-informativo.md?raw'
import endodoncia from '../contenido/consentimiento-endodoncia.md?raw'
import implantes from '../contenido/consentimiento-implantes.md?raw'
import garantias from '../contenido/garantias.md?raw'
import mantenimiento from '../contenido/programa-mantenimiento.md?raw'

export const FABRICA: Record<string, string> = {
  'consentimiento-ortodoncia': consentimiento, 'opciones-pago': pago, 'aviso-informativo': aviso, 'consentimiento-endodoncia': endodoncia,
  'consentimiento-implantes': implantes, 'garantias': garantias, 'programa-mantenimiento': mantenimiento,
}
