import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { formatearMonto } from '../../lib/montos'
import { avisar, avisarError, BarraAbajo, botonPrincipal, Chip, tarjeta } from '../../ui'
import {
  arbol, conPrecioEfectivo, pendientesDeGuardar, precioValido, textoDePrecio, type FilaValorEfectiva,
} from '../../lib/valores'

/** Precio de una fila: se edita ahí mismo (palomita confirma, equis deshace) y se guarda con el botón del final. */
function PrecioEnFila({ etiqueta, precio, soloLectura, ligada, onAplicar }: {
  etiqueta: string
  precio: number | null
  soloLectura: boolean
  ligada: boolean
  onAplicar: (precio: number | null) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')

  function abrir() {
    setTexto(precio == null ? '' : String(precio))
    setError('')
    setAbierto(true)
  }
  function listo() {
    const r = precioValido(texto)
    if (!r.ok) return setError(r.error)
    if (ligada && r.precio == null) return setError('Este precio viene de Tratamientos y no puede quedar vacío.')
    onAplicar(r.precio)
    setAbierto(false)
  }

  if (soloLectura || !abierto) {
    const clase = 'num h-11 min-w-28 shrink-0 rounded-[12px] border border-campo bg-superficie px-3 text-right'
    return soloLectura
      ? <span className={`${clase} inline-flex items-center justify-end text-secundario`}>{textoDePrecio(precio)}</span>
      : <button type="button" className={clase} aria-label={etiqueta} onClick={abrir}>{textoDePrecio(precio)}</button>
  }

  return (
    <div className="flex max-w-full flex-col items-end gap-1">
      <div className="flex items-center gap-1">
        <input aria-label={etiqueta} inputMode="numeric" autoComplete="off" value={texto} autoFocus
          placeholder="Sin precio" onChange={(e) => { setTexto(e.target.value); setError('') }}
          onKeyDown={(e) => { if (e.key === 'Enter') listo(); if (e.key === 'Escape') setAbierto(false) }}
          className={`num h-11 w-28 rounded-[12px] border bg-superficie px-3 text-right outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(0,87,217,0.22)] ${error ? 'border-alerta' : 'border-campo'}`} />
        <button type="button" aria-label={`Confirmar ${etiqueta}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accion font-medium text-white" onClick={listo}>✓</button>
        <button type="button" aria-label={`Cancelar ${etiqueta}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-linea bg-superficie font-medium" onClick={() => setAbierto(false)}>✗</button>
      </div>
      {error && <span role="alert" className="max-w-56 text-right text-sm text-alerta">{error}</span>}
    </div>
  )
}

function Fila({ f, precio, sucio, soloLectura, onAplicar }: {
  f: FilaValorEfectiva
  precio: number | null
  sucio: boolean
  soloLectura: boolean
  onAplicar: (precio: number | null) => void
}) {
  const nombre = f.subtipo ? `${f.eje ? `${f.eje}: ` : ''}${f.subtipo}` : f.tipo
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="break-words font-medium">{nombre}</p>
        {sucio && <p className="text-sm text-aviso">Sin guardar</p>}
        {f.esEjemplo && <p className="mt-0.5"><Chip tono="aviso">De ejemplo</Chip></p>}
        {f.archivado && <p className="mt-0.5"><Chip tono="aviso">Tratamiento archivado</Chip></p>}
      </div>
      {f.archivado
        ? <span className="num inline-flex h-11 min-w-28 shrink-0 items-center justify-end px-3 text-secundario"><span className="sr-only">{`Precio que tenía ${f.tipo}: `}</span>{f.precioArchivado ? formatearMonto(f.precioArchivado) : 'Sin precio'}</span>
        : <PrecioEnFila etiqueta={`Precio de ${f.tipo}${f.subtipo ? `, ${f.subtipo}` : ''}`} precio={precio} soloLectura={soloLectura} ligada={!!f.tratamientoId} onAplicar={onAplicar} />}
    </li>
  )
}

export function Valores() {
  const esDoctor = usePerfil().rol === 'doctor'
  const [filas, setFilas] = useState<FilaValorEfectiva[] | null | 'error'>(null)
  const [borrador, setBorrador] = useState<Record<string, number | null>>({})
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    // El precio de una fila ligada es el del catálogo: por eso se traen las dos tablas.
    Promise.all([
      supabase.from('valores').select('id, tipo, subtipo, eje, orden, unidad, precio, tratamiento_id').is('borrado_en', null).order('orden'),
      supabase.from('tratamientos').select('id, precio, precio_es_ejemplo, borrado_en'), // también los archivados: su fila se muestra solo para leer
    ]).then(([v, t]) => setFilas(v.error || !v.data || t.error || !t.data ? 'error' : conPrecioEfectivo(v.data.map((f) => ({
      id: f.id, tipo: f.tipo, subtipo: f.subtipo, eje: f.eje, orden: f.orden, unidad: f.unidad, precio: f.precio, tratamientoId: f.tratamiento_id,
    })), t.data)))
  }, [])

  if (filas === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los precios. Revise su internet e intente de nuevo.</p>
  if (!filas) return null

  const precioDe = (f: FilaValorEfectiva) => (f.id in borrador ? borrador[f.id] : f.precio)
  const aplicar = (f: FilaValorEfectiva, precio: number | null) => setBorrador((b) => {
    const siguiente = { ...b }
    if (precio === f.precio) delete siguiente[f.id]
    else siguiente[f.id] = precio
    return siguiente
  })
  const pendientes = pendientesDeGuardar(filas, borrador)

  async function guardarPrecios() {
    if (pendientes.length === 0) return
    setGuardando(true)
    // Una fila ligada se escribe solo en el catálogo (la base quita sola la marca de ejemplo); una sin enlace, en valores.
    // Sin .select('id') una asistente (que la base frena) vería 0 filas sin error y la pantalla diría "Guardado".
    const escritos = await Promise.all(pendientes.map(async (c) => {
      const q = c.tratamientoId
        ? supabase.from('tratamientos').update({ precio: c.precio }).eq('id', c.tratamientoId).is('borrado_en', null) // uno archivado no se edita: se reactiva primero
        : supabase.from('valores').update({ precio: c.precio }).eq('id', c.id)
      const { data, error } = await q.select('id')
      return !error && data?.length === 1
    }))
    setGuardando(false)
    if (escritos.some((r) => !r)) return avisarError()
    setFilas((fs) => (fs as FilaValorEfectiva[]).map((f) => {
      const c = pendientes.find((p) => p.id === f.id)
      return c ? { ...f, precio: c.precio, esEjemplo: false } : f
    }))
    setBorrador({})
    avisar('Guardado')
  }

  const tipos = arbol(filas)
  const barra = esDoctor && (
    <BarraAbajo>
      <p className="min-w-0 text-sm font-medium text-secundario">{pendientes.length === 0 ? 'Confirme cada precio en su fila. Guardar los escribe todos.' : `${pendientes.length} ${pendientes.length === 1 ? 'precio sin guardar' : 'precios sin guardar'}`}</p>
      <button type="button" className={`${botonPrincipal} shrink-0`} disabled={pendientes.length === 0 || guardando} onClick={guardarPrecios}>{guardando ? 'Guardando…' : 'Guardar'}</button>
    </BarraAbajo>
  )

  return (
    <div className="pb-[calc(var(--barra-abajo,0px)+1.5rem)]">
      <h1 className="text-3xl font-semibold leading-tight">Valores</h1>
      <p className="mt-2 max-w-2xl text-secundario">Los precios de la clínica, por tipo de tratamiento. Si un tipo tiene subtipos, cada uno tiene su precio. Al elegirlo en el plan, ese precio se llena solo. Si falta, dice «Sin precio».</p>
      <p className="mt-2 max-w-2xl text-sm text-secundario">Los tratamientos que no están aquí, incluidos los que crea la clínica, tienen su precio en <a href="#/tratamientos" className="font-medium text-texto underline">Tratamientos</a>.</p>
      {esDoctor && filas.some((f) => f.esEjemplo) && (
        <p className="mt-6 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
          Los precios marcados "De ejemplo" no son los de la clínica todavía. Al cambiar el precio, deja de ser de ejemplo.
        </p>
      )}
      {!esDoctor && <p className="mt-6 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">Los precios los cambia el doctor. Usted los puede ver.</p>}
      {filas.length === 0 && <p className="mt-8 text-secundario">Todavía no hay precios cargados.</p>}
      <div className="mt-8 flex flex-col gap-3">
        {tipos.map((tipo) => {
          const conSubtipos = tipo.subtipos.length > 0
          if (!conSubtipos && tipo.fila) {
            const f = tipo.fila
            return (
              <ul key={tipo.tipo} className={`${tarjeta} px-4 sm:px-6`}>
                <Fila f={f} precio={precioDe(f)} sucio={f.id in borrador} soloLectura={!esDoctor} onAplicar={(p) => aplicar(f, p)} />
              </ul>
            )
          }
          return (
            <details key={tipo.tipo} className={`${tarjeta} px-4 sm:px-6`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 break-words font-medium">{tipo.tipo}</span>
                <span className="shrink-0 text-sm text-secundario">{tipo.subtipos.length} subtipos</span>
              </summary>
              <ul className="divide-y divide-linea border-t border-linea">
                {tipo.subtipos.map((f) => (
                  <Fila key={f.id} f={f} precio={precioDe(f)} sucio={f.id in borrador} soloLectura={!esDoctor} onAplicar={(p) => aplicar(f, p)} />
                ))}
              </ul>
            </details>
          )
        })}
      </div>
      {barra}
    </div>
  )
}
