import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar } from '../../lib/db'
import { usePerfil } from '../../sesion'
import { buscarDescripciones, estaEditada, textoParaRestaurar, type FilaDescripcion } from '../../lib/descripciones'
import { botonPrincipal, botonSecundario, campo, Chip, tarjeta, useAvisoSiHayPendiente } from '../../ui'

type Tipo = 'hallazgos' | 'tratamientos'
type Fila = FilaDescripcion
const COLUMNAS = 'id, grupo, nombre, texto_paciente, texto_original'
const ROTULO: Record<Tipo, { pestana: string; uno: string; buscar: string; vacio: string }> = {
  hallazgos: { pestana: 'Diagnósticos', uno: 'diagnóstico', buscar: 'Buscar un diagnóstico', vacio: 'Elija un diagnóstico de la lista para ver y cambiar lo que lee el paciente.' },
  tratamientos: { pestana: 'Tratamientos', uno: 'tratamiento', buscar: 'Buscar un tratamiento', vacio: 'Elija un tratamiento de la lista para ver y cambiar lo que lee el paciente.' },
}

/**
 * Editar descripciones: lo que lee el paciente en su documento sobre cada diagnóstico y cada tratamiento. Es el único lugar donde se cambian estos textos
 * (en Tratamientos y en Hallazgos hay un enlace aquí): así no hay dos campos que se pisen. Solo el doctor los cambia (la base también lo exige).
 */
export function EditarDescripciones() {
  const esDoctor = usePerfil().rol === 'doctor'
  const [pestana, setPestana] = useState<Tipo>('hallazgos')
  const [filas, setFilas] = useState<Record<Tipo, Fila[]> | null | 'error'>(null)
  const [busqueda, setBusqueda] = useState('')
  const [elegido, setElegido] = useState<string | null>(null)
  const sucio = useRef(false)

  useEffect(() => {
    Promise.all([
      supabase.from('hallazgos').select(COLUMNAS).is('borrado_en', null),
      supabase.from('tratamientos').select(COLUMNAS).is('borrado_en', null),
    ]).then(([h, t]) => setFilas(h.error || t.error ? 'error' : { hallazgos: h.data as Fila[], tratamientos: t.data as Fila[] }))
  }, [])

  if (filas === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar las descripciones. Revise su internet e intente de nuevo.</p>
  if (!filas) return null

  /** Cambiar de lista o de elemento con texto sin guardar pregunta antes: no se pierde lo escrito por un toque. */
  const puedeSalir = () => !sucio.current || window.confirm('Tiene cambios sin guardar en este texto. ¿Quiere descartarlos?')
  const elegir = (id: string | null) => { if (!puedeSalir()) return; sucio.current = false; setElegido(id) }
  const cambiarPestana = (nueva: Tipo) => { if (nueva === pestana || !puedeSalir()) return; sucio.current = false; setPestana(nueva); setElegido(null); setBusqueda('') }
  const alGuardar = (fila: Fila) => setFilas((f) => { const l = f as Record<Tipo, Fila[]>; return { ...l, [pestana]: l[pestana].map((x) => (x.id === fila.id ? fila : x)) } })

  const todas = [...filas[pestana]].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const visibles = buscarDescripciones(todas, busqueda)
  const actual = todas.find((f) => f.id === elegido) ?? null
  const r = ROTULO[pestana]

  return (
    <>
      <h1 className="text-3xl font-semibold leading-tight">Editar descripciones</h1>
      <p className="mt-2 text-secundario sm:max-w-2xl">
        Estos son los textos que el paciente lee en su documento sobre cada diagnóstico y cada tratamiento. {esDoctor ? 'Un cambio vale para los documentos que se armen desde ahora: un plan ya enviado conserva su PDF.' : 'Los cambia el doctor; usted los puede leer.'}
      </p>
      <div role="tablist" aria-label="Descripciones" className="vidrio mt-6 mb-6 inline-flex w-full rounded-full p-1.5 sm:w-auto">
        {(['hallazgos', 'tratamientos'] as const).map((clave) => (
          <button key={clave} role="tab" aria-selected={pestana === clave} onClick={() => cambiarPestana(clave)}
            className={`h-11 flex-1 rounded-full px-3 text-[0.95rem] font-semibold sm:flex-none sm:px-6 sm:text-base transition duration-100 active:scale-[0.97] ${pestana === clave ? 'bg-accion text-white shadow-[0_3px_8px_rgba(0,60,170,0.28)]' : 'text-[#26262A] hover:bg-white/50'}`}>
            {ROTULO[clave].pestana}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <section aria-label={`Lista de ${r.pestana.toLowerCase()}`} className={`${tarjeta} flex flex-col gap-3 p-4 sm:p-5 ${actual ? 'max-lg:hidden' : ''}`}>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">{r.buscar}</span>
            <input type="search" className={campo} placeholder="Nombre o palabras del texto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </label>
          <p role="status" className="text-sm text-secundario">{visibles.length === todas.length ? `${todas.length} en total` : `${visibles.length} de ${todas.length}`}</p>
          {visibles.length === 0 ? <p className="py-4 text-secundario">No hay nada con esas palabras.</p> : (
            <ul className="-mx-2 flex max-h-[calc(100dvh-340px)] min-h-40 flex-col overflow-y-auto">
              {visibles.map((f) => (
                <li key={f.id}>
                  <button type="button" aria-current={f.id === elegido ? 'true' : undefined} onClick={() => elegir(f.id)}
                    className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left transition duration-100 hover:bg-black/[0.04] ${f.id === elegido ? 'bg-info-fondo' : ''}`}>
                    <span className="min-w-0"><span className="block font-medium">{f.nombre}</span><span className="block truncate text-sm text-secundario">{f.grupo}</span></span>
                    {estaEditada(f) ? <Chip tono="info">Editado</Chip> : f.texto_original === null ? <Chip>Propio</Chip> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Texto para el paciente" className={`${tarjeta} p-5 sm:p-6 ${actual ? '' : 'max-lg:hidden'}`}>
          {actual
            ? <Editor key={`${pestana}-${actual.id}`} tabla={pestana} fila={actual} esDoctor={esDoctor} uno={r.uno} sucio={sucio} onGuardado={alGuardar} onVolver={() => elegir(null)} />
            : <p className="text-secundario">{r.vacio}</p>}
        </section>
      </div>
    </>
  )
}

function Editor({ tabla, fila, esDoctor, uno, sucio, onGuardado, onVolver }: {
  tabla: Tipo; fila: Fila; esDoctor: boolean; uno: string; sucio: { current: boolean }; onGuardado: (f: Fila) => void; onVolver: () => void
}) {
  const [texto, setTexto] = useState(fila.texto_paciente)
  const [guardando, setGuardando] = useState(false)
  const cambiado = texto.trim() !== fila.texto_paciente.trim()
  sucio.current = cambiado
  useAvisoSiHayPendiente(cambiado)
  useEffect(() => () => { sucio.current = false }, [sucio])

  async function guardarTexto(nuevo: string) {
    setGuardando(true)
    const f = await guardar<Fila>(tabla, fila.id, { texto_paciente: nuevo.trim() })
    setGuardando(false)
    if (!f) return
    onGuardado(f)
    setTexto(f.texto_paciente)
  }
  const original = textoParaRestaurar(fila)

  return (
    <div className="flex flex-col gap-4">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-accion lg:hidden" onClick={onVolver}>← Volver a la lista</button>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{fila.nombre}</h2>
          <p className="text-sm text-secundario">{fila.grupo}</p>
        </div>
        {estaEditada(fila) ? <Chip tono="info">Editado</Chip> : fila.texto_original === null ? <Chip>Propio de la clínica</Chip> : <Chip>Texto de fábrica</Chip>}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Lo que lee el paciente sobre este {uno}</span>
        <textarea className={`${campo} h-auto min-h-56 py-2.5 leading-relaxed`} rows={9} value={texto} readOnly={!esDoctor} onChange={(e) => setTexto(e.target.value)} />
      </label>
      {esDoctor ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={botonPrincipal} disabled={!cambiado || guardando} onClick={() => void guardarTexto(texto)}>{guardando ? 'Guardando…' : 'Guardar'}</button>
          {cambiado && <button type="button" className={botonSecundario} onClick={() => setTexto(fila.texto_paciente)}>Descartar cambios</button>}
          {fila.texto_original !== null && (
            <button type="button" className={botonSecundario} disabled={original === null || guardando}
              onClick={() => { if (original !== null && window.confirm(`¿Volver al texto original de «${fila.nombre}»? Se pierde lo que se cambió en el texto.`)) void guardarTexto(original) }}>
              Volver al texto original
            </button>
          )}
        </div>
      ) : <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">Solo el doctor cambia estos textos.</p>}
      {fila.texto_original !== null && estaEditada(fila) && (
        <details className="text-sm text-secundario">
          <summary className="cursor-pointer font-medium text-texto">Ver el texto original</summary>
          <p className="mt-2 whitespace-pre-line leading-relaxed">{fila.texto_original}</p>
        </details>
      )}
    </div>
  )
}
