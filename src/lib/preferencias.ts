// Las preferencias de PRESENTACIÓN de la clínica (cómo se numeran los dientes y en qué moneda se escriben los montos). Se fijan una vez al entrar, al cambiarlas en
// Preferencias y al armar un PDF; todo lo que escribe un diente o un monto las lee de aquí (nomenclatura.ts y _shared/moneda.ts). Nada de esto toca los datos.
import { fijarMoneda } from '../../supabase/functions/_shared/moneda.ts'
import { fijarNomenclatura } from './nomenclatura.ts'

export function fijarPreferenciasDePresentacion(c: { nomenclatura?: unknown; moneda?: unknown } | null | undefined) {
  fijarNomenclatura(c?.nomenclatura)
  fijarMoneda(c?.moneda)
}
