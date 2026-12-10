import { useId, useMemo, useRef, useState } from 'react'
import { avisar, botonSecundario, campo, Chip } from '../../ui'
import { NOMENCLATURAS, nombreDiente, type Nomenclatura } from '../../lib/nomenclatura'
import { esColones, formatearMonto } from '../../../supabase/functions/_shared/moneda.ts'
import { AVISO_MONEDA_NO_CONVIERTE, monedasParaElegir, nombreDeMoneda } from '../../lib/monedas'
import { armarCorreoDelPaciente, CAMPOS, CUERPO_DE_FABRICA, ASUNTO_DE_FABRICA, MAX_ASUNTO, MAX_CUERPO, valoresDelCorreo } from '../../../supabase/functions/_shared/correo-plantilla.ts'
import { avisoDeCamposQueSeQuitan, esDeFabrica, insertarCampo, problemaDeLaPlantilla } from '../../lib/plantillaCorreo'
import { traeMonto } from '../../documento/reporte'

// Los paneles de Preferencias de PRESENTACIÓN (numeración de los dientes, moneda, idioma y correo al paciente). Ya no guardan solos: reciben lo que se está escribiendo
// y lo devuelven; quien guarda es el botón Guardar de la sección (Ajustes.tsx).
const IDIOMAS = [{ id: 'es', texto: 'Español' }, { id: 'pt', texto: 'Portugués' }, { id: 'en', texto: 'Inglés' }, { id: 'de', texto: 'Alemán' }, { id: 'fr', texto: 'Francés' }, { id: 'ru', texto: 'Ruso' }]
const SECCION = 'flex flex-col gap-4'
const OPCION = 'flex min-h-11 cursor-pointer items-start gap-3 rounded-[12px] border border-linea bg-superficie px-3.5 py-2.5 has-[:checked]:border-accion has-[:checked]:bg-info-fondo has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accion'

export function Numeracion({ valor, onCambiar }: { valor: Nomenclatura; onCambiar: (n: Nomenclatura) => void }) {
  const grupo = useId()
  return (
    <section className={SECCION} aria-labelledby={`${grupo}t`}>
      <div>
        <h3 id={`${grupo}t`} className="text-lg font-semibold">Numeración de los dientes</h3>
        <p className="mt-1 text-sm text-secundario">Cambia solo cómo se ven los números en la pantalla, el PDF y el correo. Lo que ya está guardado no se toca.</p>
      </div>
      <div role="radiogroup" aria-labelledby={`${grupo}t`} className="flex flex-col gap-2">
        {NOMENCLATURAS.map((n) => (
          <label key={n.id} className={OPCION}>
            <input type="radio" name={grupo} className="mt-1 size-5 accent-accion" checked={valor === n.id} onChange={() => onCambiar(n.id)} />
            <span><span className="block font-medium">{n.texto}</span><span className="block text-sm text-secundario">{n.ayuda}</span></span>
          </label>
        ))}
      </div>
      <p className="text-sm text-secundario">Con la elegida, el primer molar de arriba a la derecha se llama <b className="num font-semibold text-texto">{nombreDiente(16, valor)}</b>.</p>
    </section>
  )
}

export function Moneda({ valor, inicial, onCambiar, error }: { valor: string; inicial: string; onCambiar: (m: string) => void; error?: string }) {
  const id = useId()
  const [buscar, setBuscar] = useState('')
  const monedas = useMemo(() => monedasParaElegir(buscar), [buscar])
  return (
    <section className={SECCION} aria-labelledby={`${id}t`}>
      <div>
        <h3 id={`${id}t`} className="text-lg font-semibold">Moneda</h3>
        <p className="mt-1 text-sm text-secundario">Es el símbolo y el formato con que se escriben los montos en la pantalla, el PDF y el correo. Es colón costarricense (₡) por defecto.</p>
      </div>
      <p className="num text-sm">Moneda elegida: <b className="font-semibold">{nombreDeMoneda(valor)} ({valor})</b> · así se ve un monto: <b className="font-semibold">{formatearMonto(1250000, valor)}</b></p>
      {valor !== inicial && ( // se queda a la vista (antes y después de guardar) mientras la moneda sea otra que la de al abrir
        <p role="status" className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">
          {AVISO_MONEDA_NO_CONVIERTE} Los precios guardados siguen siendo los mismos números. <a href="#/valores" className="font-medium underline">Ir a Valores</a>
        </p>
      )}
      {error && <p className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Buscar moneda</span>
        <input type="search" className={campo} value={buscar} placeholder="Ej.: dólar, euro, MXN" onChange={(e) => setBuscar(e.target.value)} autoComplete="off" />
      </label>
      <div role="group" aria-label="Monedas" className="max-h-64 overflow-y-auto rounded-[12px] border border-linea">
        {monedas.length === 0 && <p role="status" className="px-4 py-3 text-secundario">Ninguna moneda se llama así. Pruebe con otra palabra o con el código de tres letras.</p>}
        <ul>
          {monedas.map((m, n) => (
            <li key={m.codigo} className={n === 0 ? '' : 'border-t border-linea'}>
              <button type="button" aria-pressed={m.codigo === valor} onClick={() => onCambiar(m.codigo)}
                className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-black/[0.04] focus-visible:outline-offset-[-3px] ${m.codigo === valor ? 'bg-info-fondo font-semibold' : ''}`}>
                <span className="min-w-0 break-words first-letter:uppercase">{m.nombre}</span>
                <span className="num shrink-0 text-sm text-secundario">{m.codigo}{m.codigo === valor ? ' · elegida' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-secundario">Los montos se escriben sin centavos.</p>
      {!esColones(valor) && <p className="text-sm text-secundario">Con otra moneda no se usan el aviso de tarifa mínima del Colegio ni la nota de impuestos de fábrica, que son de Costa Rica y de colones. Lo que usted escriba en «Texto de impuestos» sí sale.</p>}
    </section>
  )
}

export function Idioma() {
  const grupo = useId()
  return (
    <section className={SECCION} aria-labelledby={`${grupo}t`}>
      <div>
        <h3 id={`${grupo}t`} className="text-lg font-semibold">Idioma</h3>
        <p className="mt-1 text-sm text-secundario">Por ahora la aplicación y los documentos están solo en español. Los demás idiomas llegarán más adelante.</p>
      </div>
      <div role="radiogroup" aria-labelledby={`${grupo}t`} className="grid gap-2 sm:grid-cols-2">
        {IDIOMAS.map((i) => (
          <label key={i.id} className={OPCION}>
            <input type="radio" name={grupo} className="mt-1 size-5 accent-accion" checked={i.id === 'es'} disabled={i.id !== 'es'} readOnly />
            <span className="flex flex-wrap items-center gap-2"><span className="font-medium">{i.texto}</span>{i.id !== 'es' && <Chip>Próximamente</Chip>}</span>
          </label>
        ))}
      </div>
    </section>
  )
}

/** Datos de ejemplo para la vista previa: lo que se vería con un paciente cualquiera, con la moneda de la clínica. */
const ejemplo = (moneda: string, enlace: string) => valoresDelCorreo({
  destinatario: 'Ana Mora Vargas', paciente: 'Ana Mora Vargas', clinica: { nombre: 'Su clínica', telefonos: '2556-0000', correo: 'clinica@ejemplo.cr' }, doctor: 'Dr. Juan Pérez',
  plan: 'Ortodoncia con brackets', numero: 'P-2026-0123', rotuloTotal: 'Total', neto: { min: 1187000, max: 1187000 }, mostrarTotal: true,
  incluye: ['Ortodoncia con brackets', 'Limpieza dental'], validoHasta: new Date(Date.now() + 30 * 86_400_000), moneda, enlace,
})

export function CorreoAlPaciente({ asunto, cuerpo, moneda, onAsunto, onCuerpo }: { asunto: string; cuerpo: string; moneda: string; onAsunto: (t: string) => void; onCuerpo: (t: string) => void }) {
  const id = useId()
  const refAsunto = useRef<HTMLInputElement>(null)
  const refCuerpo = useRef<HTMLTextAreaElement>(null)
  const ultimo = useRef<'asunto' | 'cuerpo'>('cuerpo')
  const problema = problemaDeLaPlantilla(asunto, cuerpo)
  const aviso = avisoDeCamposQueSeQuitan(asunto, cuerpo)
  const vista = useMemo(() => armarCorreoDelPaciente({ asuntoPlantilla: asunto, cuerpoPlantilla: cuerpo, valores: ejemplo(moneda, 'https://su-clinica.ejemplo/p/abc123') }), [asunto, cuerpo, moneda])
  const conMontoAMano = traeMonto(cuerpo) || traeMonto(asunto)

  function poner(campoId: (typeof CAMPOS)[number]['id']) {
    const enAsunto = ultimo.current === 'asunto'
    const el = enAsunto ? refAsunto.current : refCuerpo.current
    const texto = enAsunto ? asunto : cuerpo
    const r = insertarCampo(texto, el?.selectionStart ?? texto.length, el?.selectionEnd ?? texto.length, campoId, enAsunto ? MAX_ASUNTO : MAX_CUERPO)
    if (!r) return avisar('Ya no cabe: el texto llegó al largo máximo.', true)
    ;(enAsunto ? onAsunto : onCuerpo)(r.texto)
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.cursor, r.cursor) }) // el cursor queda justo después del campo
  }

  return (
    <section className={SECCION} aria-labelledby={`${id}t`}>
      <div>
        <h3 id={`${id}t`} className="text-lg font-semibold">Correo al paciente</h3>
        <p className="mt-1 text-sm text-secundario">Este es el texto del correo que recibe el paciente con su plan. Los campos entre llaves se llenan solos con los datos de cada plan. El enlace del paciente siempre va, aunque usted lo quite del texto.</p>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Asunto</span>
        <input ref={refAsunto} className={campo} value={asunto} maxLength={MAX_ASUNTO} onFocus={() => { ultimo.current = 'asunto' }} onChange={(e) => onAsunto(e.target.value.replace(/[\r\n]+/g, ' '))} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Mensaje</span>
        <textarea ref={refCuerpo} className="min-h-56 w-full rounded-[12px] border border-campo bg-superficie px-3 py-2.5 leading-relaxed outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] disabled:border-linea disabled:bg-black/[0.03] disabled:text-secundario"
          value={cuerpo} maxLength={MAX_CUERPO} onFocus={() => { ultimo.current = 'cuerpo' }} onChange={(e) => onCuerpo(e.target.value)} />
        <span className="num text-sm text-secundario" aria-live="off">{cuerpo.length} de {MAX_CUERPO} letras</span>
      </label>

      <div role="group" aria-label="Campos que se llenan solos" className="flex flex-col gap-2">
        <p className="text-sm text-secundario">Toque un campo para ponerlo donde está el cursor (en el asunto o en el mensaje, según dónde escribió por última vez).</p>
        <div className="flex flex-wrap gap-2">
          {CAMPOS.map((c) => (
            <button key={c.id} type="button" className={`${botonSecundario} px-4 text-sm`} onClick={() => poner(c.id)}>{c.etiqueta}</button>
          ))}
        </div>
      </div>

      {problema && <p className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{problema}</p>}
      {aviso && <p role="status" className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">{aviso}</p>}
      {conMontoAMano && <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-3 text-sm text-aviso">Hay un monto escrito a mano: no cambia de un plan a otro ni se apaga cuando el documento va sin precios. Use el campo «Total del plan».</p>}

      <div>
        <button type="button" className={botonSecundario} disabled={esDeFabrica(asunto, cuerpo)} onClick={() => { onAsunto(ASUNTO_DE_FABRICA); onCuerpo(CUERPO_DE_FABRICA) }}>Volver al texto de fábrica</button>
        <p className="mt-1.5 text-sm text-secundario">Pone el texto de fábrica en pantalla; se aplica al tocar Guardar.</p>
      </div>

      <div className="flex flex-col gap-2 border-t border-linea pt-4" aria-label="Vista previa del correo">
        <h4 className="font-semibold">Así lo recibe el paciente</h4>
        <p className="text-sm text-secundario">Con datos de ejemplo. El plan va como PDF adjunto.</p>
        <div className="rounded-[12px] border border-linea bg-fondo/40 px-4 py-3 text-[0.95rem]">
          <p className="text-sm text-secundario">Asunto</p>
          <p className="font-semibold break-words">{vista.asunto}</p>
          <p className="mt-3 text-sm text-secundario">Mensaje</p>
          <p className="whitespace-pre-line break-words leading-relaxed">{vista.texto}</p>
        </div>
      </div>
    </section>
  )
}
