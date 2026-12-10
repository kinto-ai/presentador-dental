import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { formatearFecha } from '../../lib/montos'
import type { Paciente } from '../../lib/pacientes'
import { armarConsentimiento } from '../../lib/consentimiento'
import textoBase from '../../contenido/consentimiento-datos.md?raw'
import { botonPrincipal, botonSecundario } from '../../ui'

type Clinica = { nombre: string; direccion: string | null; contacto: string | null; correo: string | null }

/** **negrita** y *cursiva* dentro de una línea. */
function Linea({ t }: { t: string }) {
  return <>{t.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) => (p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : p))}</>
}

/** Los pocos elementos que usa el consentimiento: títulos, párrafos, listas y la nota de borrador. */
function Documento({ texto }: { texto: string }) {
  const bloques: ReactNode[] = []
  let parrafo: string[] = []
  let lista: string[] = []
  const cerrar = () => {
    if (parrafo.length) bloques.push(<p key={bloques.length}>{parrafo.map((l, i) => <Fragment key={i}>{i > 0 && <br />}<Linea t={l} /></Fragment>)}</p>)
    if (lista.length) bloques.push(<ul key={bloques.length} className="list-disc pl-6">{lista.map((l, i) => <li key={i}><Linea t={l} /></li>)}</ul>)
    parrafo = []
    lista = []
  }
  for (const l of texto.split('\n')) {
    if (!l.trim()) cerrar()
    else if (l.startsWith('## ')) { cerrar(); bloques.push(<h2 key={bloques.length} className="mt-2 text-lg font-semibold">{l.slice(3)}</h2>) }
    else if (l.startsWith('# ')) { cerrar(); bloques.push(<h1 key={bloques.length} className="mt-2 text-2xl font-semibold leading-tight">{l.slice(2)}</h1>) }
    else if (l.startsWith('> ')) { cerrar(); bloques.push(<p key={bloques.length} role="note" className="rounded-[10px] border border-aviso/30 bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso"><Linea t={l.slice(2)} /></p>) }
    else if (l.startsWith('- ')) { if (parrafo.length) cerrar(); lista.push(l.slice(2)) }
    else { if (lista.length) cerrar(); parrafo.push(l) }
  }
  cerrar()
  return <div className="flex flex-col gap-3 leading-relaxed">{bloques}</div>
}

/** Vista imprimible del consentimiento de datos (Ley 8968): ya lleno con la clínica y el paciente; con window.print() sale en papel o PDF. */
export function Consentimiento({ pacienteId }: { pacienteId: string }) {
  const { clinicaId } = usePerfil()
  const [datos, setDatos] = useState<{ paciente: Paciente; clinica: Clinica } | null | 'error'>(null)

  useEffect(() => {
    Promise.all([
      supabase.from('pacientes').select('id, nombre, cedula, encargado_nombre, encargado_cedula').eq('id', pacienteId).is('borrado_en', null).maybeSingle(),
      supabase.from('clinicas').select('nombre, direccion, contacto, correo').eq('id', clinicaId).is('borrado_en', null).single(),
    ]).then(([p, c]) => setDatos(p.error || c.error || !p.data ? 'error' : { paciente: p.data as Paciente, clinica: c.data as Clinica }))
  }, [pacienteId, clinicaId])

  if (datos === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos preparar el consentimiento. Revise su internet e intente de nuevo.</p>
  if (!datos) return null

  const { paciente, clinica } = datos
  const conEncargado = !!paciente.encargado_nombre?.trim()
  const texto = armarConsentimiento(textoBase, {
    clinica_nombre: clinica.nombre, clinica_direccion: clinica.direccion, clinica_telefonos: clinica.contacto, clinica_correo: clinica.correo,
    paciente_nombre: paciente.nombre, paciente_cedula: paciente.cedula, encargado_nombre: paciente.encargado_nombre, encargado_cedula: paciente.encargado_cedula,
    fecha: formatearFecha(new Date()),
  }, conEncargado)
  const faltan = !clinica.direccion || !clinica.contacto || !clinica.correo

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <a href={`#/pacientes/${paciente.id}`} className={botonSecundario}>← Volver a la ficha</a>
        <button className={botonPrincipal} onClick={() => window.print()}>Imprimir</button>
        <span className="text-sm text-secundario">{conEncargado ? 'Versión para el encargado del menor.' : 'Versión para el paciente.'}</span>
      </div>
      {faltan && (
        <p role="status" className="mb-6 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso print:hidden">
          Faltan datos de la clínica (dirección, teléfonos o correo): saldrán como líneas en blanco. Complételos en <a className="underline" href="#/preferencias">Preferencias</a>.
        </p>
      )}
      <article className="mx-auto max-w-[720px] rounded-[12px] border border-linea bg-superficie p-6 sm:p-10 print:max-w-none print:border-0 print:p-0">
        <Documento texto={texto} />
      </article>
    </>
  )
}
