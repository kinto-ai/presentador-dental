import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { usePerfil } from '../../sesion'
import { avisar, avisarError, botonSecundario, Chip, MontoEditable, tarjeta } from '../../ui'
import { NuevoTratamiento } from './NuevoTratamiento'
import { porGrupo, type Tratamiento } from './tipos'

type Fila = Tratamiento & { borrado_en: string | null }

const UNIDAD: Record<Tratamiento['unidad'], string> = { unidad: 'por servicio', diente: 'por diente', arcada: 'por arcada', cuotas: 'total en cuotas' }
export function Tratamientos() {
  const esDoctor = usePerfil().rol === 'doctor'
  const [filas, setFilas] = useState<Fila[] | null | 'error'>(null)

  useEffect(() => {
    supabase.from('tratamientos').select('id, grupo, nombre, unidad, precio, precio_es_ejemplo, texto_paciente, borrado_en') // también los archivados, para poder reactivarlos
      .then(({ data, error }) => setFilas(error ? 'error' : (data as Fila[])))
  }, [])

  if (filas === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los tratamientos. Revise su internet e intente de nuevo.</p>
  if (!filas) return null

  async function cambiar(id: string, cambios: Partial<Tratamiento>) {
    const nueva = await guardar<Tratamiento>('tratamientos', id, cambios)
    // Solo las columnas enviadas (la respuesta puede traer un texto viejo); la marca de ejemplo la decide la base.
    if (nueva) setFilas((fs) => (fs as Fila[]).map((f) => (f.id === id ? { ...f, ...cambios, precio_es_ejemplo: nueva.precio_es_ejemplo } : f)))
    return !!nueva
  }

  /** Archivar quita el tratamiento de las listas y de los planes nuevos; las líneas de los planes que ya lo usan no se tocan (son copias). Solo el doctor (la base lo exige). */
  async function marcarArchivado(f: Fila, borrado_en: string | null) {
    const { data, error } = await supabase.from('tratamientos').update({ borrado_en }).eq('id', f.id).select('id')
    // El nombre es único entre los activos: reactivar uno cuyo nombre ya usa otro tratamiento activo la base lo rechaza con 23505.
    if (error?.code === '23505') return avisar('Ya hay un tratamiento activo con ese nombre. Cambie el nombre de uno de los dos y vuelva a intentar.', true)
    if (error || !data?.length) return avisarError()
    avisar('Guardado')
    setFilas((fs) => (fs as Fila[]).map((x) => (x.id === f.id ? { ...x, borrado_en } : x)))
  }

  const activos = filas.filter((f) => !f.borrado_en)
  const archivados = filas.filter((f) => f.borrado_en)
  const hayEjemplos = activos.some((f) => f.precio_es_ejemplo)
  return (
    <>
      {esDoctor && <NuevoTratamiento grupos={[...new Set(activos.map((f) => f.grupo))].sort()} onCreado={(t) => setFilas((fs) => [...(fs as Fila[]), { ...t, borrado_en: null }])} />}
      <p className="mb-6 text-sm text-secundario">El texto que lee el paciente sobre cada tratamiento se cambia en <a href="#/descripciones" className="font-medium text-texto underline">Editar descripciones</a>.</p>
      {hayEjemplos && esDoctor && (
        <p className="mb-8 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
          Los precios marcados "De ejemplo" no son los de la clínica todavía. Al cambiar un precio, o con "Usar este precio", deja de ser de ejemplo.
        </p>
      )}
      <div className="flex flex-col gap-10">
        {porGrupo(activos).map(([grupo, items]) => (
          <section key={grupo}>
            <h2 className="mb-3 text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">{grupo}</h2>
            <ul className={`${tarjeta} divide-y divide-linea`}>
              {items.map((t) => (
                <li key={t.id} className="p-4 sm:px-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-medium">{t.nombre}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-secundario">
                        {UNIDAD[t.unidad]}
                        {t.precio_es_ejemplo && (
                          <>
                            <Chip tono="aviso">De ejemplo</Chip>
                            {esDoctor && <button aria-label={`Usar este precio para ${t.nombre}`} onClick={() => cambiar(t.id, { precio_es_ejemplo: false })}
                              className="h-[26px] rounded-full border border-linea bg-superficie px-2.5 text-[0.8rem] font-medium text-texto">Usar este precio</button>}
                          </>
                        )}
                      </p>
                    </div>
                    <MontoEditable etiqueta={`Precio de ${t.nombre}`} valor={t.precio} onGuardar={(precio) => cambiar(t.id, { precio })} />
                  </div>
                  {esDoctor && (
                    <button type="button" className="mt-3 text-sm text-secundario underline"
                      onClick={() => { if (window.confirm(`¿Archivar «${t.nombre}»? Deja de ofrecerse al armar planes nuevos. Los planes que ya lo usan conservan su línea y su texto. Después se puede reactivar.`)) void marcarArchivado(t, new Date().toISOString()) }}>
                      Archivar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {esDoctor && archivados.length > 0 && (
        <section aria-label="Tratamientos archivados" className={`${tarjeta} mt-10 p-5 sm:p-6`}>
          <h2 className="text-lg font-semibold">Archivados</h2>
          <ul className="mt-3 divide-y divide-linea">
            {archivados.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                <span>{t.nombre}<span className="block text-sm text-secundario">{t.grupo}</span></span>
                <button type="button" className={botonSecundario} onClick={() => void marcarArchivado(t, null)}>Reactivar</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
