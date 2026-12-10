import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatearFecha } from '../../lib/montos'
import { estadoVisible } from '../../lib/enviar'
import { traerTodas } from '../../lib/paginas'
import { COLUMNAS_LISTA, conRespuestas, fechaDelPlan, filtrarPlanes, ordenarPlanes, type ColumnaOrden, type DireccionOrden, type FilaPlan } from '../../lib/planes'
import { clienteSupabase, duplicarPlan } from '../../lib/duplicar'
import { avisar, avisarError, botonPrincipal, botonSecundario, Chip, tarjeta } from '../../ui'
import { Ventana } from '../../components/Ventana'
import { ESTADOS, type EstadoPlan } from './tipos'

const ESTADOS_ARCHIVABLES: EstadoPlan[] = ['borrador', 'por_aprobar', 'aprobado']

/** Todos los planes de la clínica, con filtro por estado, buscador, orden por columna, duplicar y archivar. */
export function TodosLosPlanes() {
  const [planes, setPlanes] = useState<FilaPlan[] | null | 'error'>(null)
  const [estado, setEstado] = useState<EstadoPlan | 'todos'>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [columna, setColumna] = useState<ColumnaOrden>('fecha')
  const [direccion, setDireccion] = useState<DireccionOrden>('desc')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [archivar, setArchivar] = useState<FilaPlan | null>(null)

  function cargar() {
    // La última respuesta del paciente es un extra: si su consulta falla, la lista sale igual, sin los "Respondió".
    const respuestas = traerTodas<{ plan_id: string; tipo: string }>((d, h) => supabase.from('plan_ultima_respuesta').select('plan_id, tipo').order('plan_id').range(d, h) as unknown as PromiseLike<{ data: { plan_id: string; tipo: string }[] | null; error: unknown }>)
    traerTodas<FilaPlan>((d, h) => supabase.from('planes').select(COLUMNAS_LISTA).is('borrado_en', null).order('creado_en', { ascending: false }).order('id').range(d, h) as unknown as PromiseLike<{ data: FilaPlan[] | null; error: unknown }>)
      .then(async ({ data, error }) => setPlanes(error || !data ? 'error' : conRespuestas(data, (await respuestas).data ?? [])))
  }

  useEffect(() => { cargar() }, [])

  const visibles = useMemo(() => (Array.isArray(planes) ? ordenarPlanes(filtrarPlanes(planes, estado, busqueda), columna, direccion) : []), [planes, estado, busqueda, columna, direccion])
  const opciones: [EstadoPlan | 'todos', string][] = [['todos', 'Todos'], ...(Object.entries(ESTADOS) as [EstadoPlan, { texto: string }][]).map(([k, v]): [EstadoPlan, string] => [k, v.texto])]

  function alOrdenar(siguiente: ColumnaOrden) {
    if (siguiente === columna) setDireccion((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setColumna(siguiente); setDireccion(siguiente === 'fecha' ? 'desc' : 'asc') }
  }

  async function duplicar(p: FilaPlan) {
    setOcupado(p.id)
    const r = await duplicarPlan(clienteSupabase(supabase), p.id)
    setOcupado(null)
    if (!r.ok) {
      if (r.motivo) return avisar(r.motivo, true)
      if (!r.incompleta) return avisarError()
      avisar('Quedó una copia incompleta de este plan. Archívela desde la lista.', true)
      return cargar()
    }
    avisar(`Plan duplicado: «${r.nombre}». Está en la lista.`)
    cargar()
  }

  async function confirmarArchivo() {
    if (!archivar) return
    setOcupado(archivar.id)
    // Solo se archiva en estos estados (como el botón): archivar un plan enviado le apagaría el enlace al paciente. .select('id') porque la base puede frenar el update sin error.
    const { data, error } = await supabase.from('planes').update({ borrado_en: new Date().toISOString() }).eq('id', archivar.id).in('estado', ESTADOS_ARCHIVABLES).select('id')
    setOcupado(null)
    if (error || data?.length !== 1) return avisarError()
    setPlanes((prev) => (Array.isArray(prev) ? prev.filter((x) => x.id !== archivar.id) : prev))
    setArchivar(null)
    avisar('Plan archivado')
  }

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold leading-tight">Planes</h1>
        <a className={botonPrincipal} href="#/planes/nuevo">Nuevo plan</a>
      </div>

      <input type="search" aria-label="Buscar plan" placeholder="Paciente, plan o N.º de presupuesto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
        className="mb-4 h-14 w-full rounded-full border border-campo bg-superficie px-5 text-[1.05rem] outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)]" />

      <div role="group" aria-label="Filtrar por estado" className="mb-6 flex flex-wrap gap-2">
        {opciones.map(([clave, texto]) => (
          <button key={clave} aria-pressed={estado === clave} onClick={() => setEstado(clave)}
            className={`h-9 rounded-full border px-3.5 text-sm font-medium ${estado === clave ? 'border-accion bg-accion text-white' : 'border-linea bg-superficie'}`}>{texto}</button>
        ))}
      </div>

      {planes === 'error' ? (
        <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los planes. Revise su internet e intente de nuevo.</p>
      ) : !planes ? null : planes.length === 0 ? (
        <p className="text-secundario">Todavía no hay planes. Cree el primero con «Nuevo plan».</p>
      ) : visibles.length === 0 ? (
        <p className="text-secundario">Ningún plan coincide con lo que buscó.</p>
      ) : (
        <>
          <ul className={`${tarjeta} divide-y divide-linea md:hidden`}>
            {visibles.map((p) => <Fila key={p.id} plan={p} ocupado={ocupado !== null} aqui={ocupado === p.id} onDuplicar={() => duplicar(p)} onArchivar={() => setArchivar(p)} />)}
          </ul>
          <div className={`${tarjeta} max-md:hidden overflow-x-auto`}>
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-linea text-sm text-secundario">
                  <Th columna="nombre" actual={columna} direccion={direccion} onOrdenar={alOrdenar}>Nombre</Th>
                  <Th columna="paciente" actual={columna} direccion={direccion} onOrdenar={alOrdenar}>Paciente</Th>
                  <th className="px-4 py-3 font-medium">N.º</th>
                  <Th columna="fecha" actual={columna} direccion={direccion} onOrdenar={alOrdenar}>Fecha</Th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((p) => {
                  const visto = estadoVisible(p)
                  const { etiqueta, fecha } = fechaDelPlan(p)
                  return (
                    <tr key={p.id} className="border-b border-linea last:border-0">
                      <td className="px-4 py-3 font-medium"><a className="underline-offset-2 hover:underline" href={rutaPlan(p)}>{p.nombre}{p.version > 1 && <span className="font-normal text-secundario"> · versión {p.version}</span>}</a></td>
                      <td className="px-4 py-3">{p.pacientes?.nombre ?? 'Paciente'}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-secundario">{p.numero ?? ''}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-secundario">{etiqueta} el {formatearFecha(new Date(fecha))}</td>
                      <td className="px-4 py-3"><Estado plan={p} visto={visto} /></td>
                      <td className="px-4 py-3"><Acciones plan={p} ocupado={ocupado !== null} aqui={ocupado === p.id} onDuplicar={() => duplicar(p)} onArchivar={() => setArchivar(p)} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {archivar && (
        <Ventana titulo="¿Archivar este plan?" etiquetadoPor="archivar-titulo" pequena ancho="sm:max-w-md" onCerrar={() => { if (!ocupado) setArchivar(null) }}>
          <div className="p-5 sm:p-6">
            <h2 id="archivar-titulo" className="text-lg font-semibold">¿Archivar este plan?</h2>
            <p className="mt-2 text-secundario">«{archivar.nombre}» de {archivar.pacientes?.nombre ?? 'este paciente'} deja de verse en la lista. No se borra: el historial, la aprobación y el consentimiento siguen guardados.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button className={botonSecundario} onClick={() => setArchivar(null)} disabled={ocupado === archivar.id}>Cancelar</button>
              <button className={botonPrincipal} onClick={confirmarArchivo} disabled={ocupado === archivar.id}>{ocupado === archivar.id ? 'Archivando…' : 'Archivar'}</button>
            </div>
          </div>
        </Ventana>
      )}
    </>
  )
}

function Th({ columna, actual, direccion, onOrdenar, children }: { columna: ColumnaOrden; actual: ColumnaOrden; direccion: DireccionOrden; onOrdenar: (c: ColumnaOrden) => void; children: string }) {
  const activa = columna === actual
  return (
    <th className="px-4 py-3 font-medium" aria-sort={activa ? (direccion === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="inline-flex items-center gap-1" onClick={() => onOrdenar(columna)}>
        {children}
        {activa && <span aria-hidden="true">{direccion === 'asc' ? '↑' : '↓'}</span>}
      </button>
    </th>
  )
}

function Estado({ plan, visto }: { plan: FilaPlan; visto: EstadoPlan }) {
  return (
    <span className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
      {visto === 'enviado' && plan.respuesta && <Chip tono="aviso">Respondió</Chip>}
      <Chip tono={ESTADOS[visto].tono}>{ESTADOS[visto].texto}</Chip>
    </span>
  )
}

function Acciones({ plan, ocupado, aqui, onDuplicar, onArchivar }: { plan: FilaPlan; ocupado: boolean; aqui: boolean; onDuplicar: () => void; onArchivar: () => void }) {
  return (
    <span className="flex flex-nowrap justify-end gap-2">
      <button type="button" className={`${botonSecundario} md:h-9`} disabled={ocupado} onClick={onDuplicar}>{aqui ? 'Trabajando…' : 'Duplicar'}</button>
      {ESTADOS_ARCHIVABLES.includes(plan.estado) && <button type="button" className={`${botonSecundario} md:h-9`} disabled={ocupado} onClick={onArchivar}>Archivar</button>}
    </span>
  )
}

function Fila({ plan, ocupado, aqui, onDuplicar, onArchivar }: { plan: FilaPlan; ocupado: boolean; aqui: boolean; onDuplicar: () => void; onArchivar: () => void }) {
  const visto = estadoVisible(plan)
  const { etiqueta, fecha } = fechaDelPlan(plan)
  return (
    <li className="flex flex-col gap-3 p-4">
      <a href={rutaPlan(plan)} className="min-w-0">
        <span className="block font-medium">{plan.nombre}{plan.version > 1 && <span className="font-normal text-secundario"> · versión {plan.version}</span>}</span>
        <span className="block text-sm text-secundario">{plan.pacientes?.nombre ?? 'Paciente'}{plan.numero ? ` · N.º ${plan.numero}` : ''} · {etiqueta} el {formatearFecha(new Date(fecha))}</span>
      </a>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Estado plan={plan} visto={visto} />
        <Acciones plan={plan} ocupado={ocupado} aqui={aqui} onDuplicar={onDuplicar} onArchivar={onArchivar} />
      </div>
    </li>
  )
}

const rutaPlan = (p: FilaPlan) => `#/planes/${p.id}/${p.estado === 'borrador' ? 'diagnostico' : 'plan'}`
