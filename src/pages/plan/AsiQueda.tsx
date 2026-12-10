import { useState } from 'react'
import { DentaduraVista } from '../../dentadura/VistaDentaduras'
import { AZUL_PLAN } from '../../dentadura/odontograma.js'
import type { Dentaduras } from '../../dentadura/vista'
import { tarjeta } from '../../ui'

const Muestra = ({ children }: { children: React.ReactNode }) => <svg aria-hidden width="26" height="18" viewBox="0 0 26 18" className="shrink-0">{children}</svg>

/** Una vista de solo lectura del plan: la dentadura de hoy con lo planeado en azul (lo opcional, más claro y punteado). Plegable, para no quitar lugar a las líneas ni al resumen fijo; cambia sola con el plan. */
export function AsiQuedaElPlan({ vista }: { vista: Dentaduras }) {
  const [abierto, setAbierto] = useState(false)
  const nada = !vista.hayDiagnostico && !vista.hayPlan
  return (
    <details className={`${tarjeta} overflow-hidden`} onToggle={(e) => setAbierto(e.currentTarget.open)}>
      <summary className="flex min-h-14 cursor-pointer select-none items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <span className="text-lg font-semibold">Así queda el plan</span>
        <span className="text-sm text-secundario">{abierto ? 'Ocultar' : vista.hayPlan ? 'Ver la boca con lo planeado' : 'Ver la boca'}</span>
      </summary>
      {abierto && (
        <div className="border-t border-linea p-4 sm:p-6">
          {nada ? (
            <p className="text-secundario" role="status">Todavía no hay dientes con diagnóstico ni tratamiento. Elija los dientes de cada línea del plan y aquí se verá cómo queda.</p>
          ) : (
            <>
              <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Qué significa cada marca">
                <li className="flex items-center gap-2"><Muestra><circle cx="9" cy="9" r="6" fill="#fdfaf3" stroke="#c4b8a2" strokeWidth="1.5" /></Muestra>La situación de hoy</li>
                <li className="flex items-center gap-2"><Muestra><circle cx="9" cy="9" r="6" fill="none" stroke={AZUL_PLAN} strokeWidth="2.4" /></Muestra>Lo que se planea hacer, en azul</li>
                {vista.hayOpcional && <li className="flex items-center gap-2"><Muestra><circle cx="9" cy="9" r="6" fill="none" stroke={AZUL_PLAN} strokeWidth="2" strokeDasharray="3 2.5" strokeOpacity="0.55" /></Muestra>Opcional: más claro y punteado</li>}
                {vista.sinDibujoPlan.length > 0 && <li className="flex items-center gap-2"><Muestra><circle cx="9" cy="9" r="6" fill="none" stroke="#6b7280" strokeWidth="1.6" strokeDasharray="4 3" /></Muestra>Anillo gris: algo sin dibujo</li>}
              </ul>
              <DentaduraVista vista={vista} modo="plan" />
            </>
          )}
        </div>
      )}
    </details>
  )
}
