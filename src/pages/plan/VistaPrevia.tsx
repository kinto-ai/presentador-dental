import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { faltaEnPreferencias } from '../../documento/armar'
import { anexosConBorrador } from '../../documento/anexos'
import { colorClinica } from '../../documento/color'
import { cargarDatos } from '../../documento/datos'
import { reducirFoto, subirFoto } from '../../documento/fotos'
import { ErrorImagenDocumento } from '../../documento/imagenes'
import { TITULO_FOTOS, montosEscritosAMano, montosVisibles, type CasillaFoto, type IdInterruptor, type ReporteDocumento } from '../../documento/reporte'
import type { DatosPresupuesto } from '../../documento/tipos'
import { cambioEnOtraVentana, vistaVigente } from '../../documento/vigente'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { avisar, botonPrincipal, tarjeta } from '../../ui'
import { ContenidoDocumento, type AccionesContenido } from './ContenidoDocumento'
import type { EstadoPlan } from './tipos'

type Anexos = DatosPresupuesto['anexos']

const listaY = (l: string[]) => (l.length <= 1 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`)



const blobADato = (b: Blob) => new Promise<string>((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = mal; r.readAsDataURL(b) })

/**
 * El documento tal cual lo verá el paciente: el mismo PDF que se descarga y se envía (documento/generar.ts), dentro de la pantalla. En celular se abre en otra pestaña.
 * Todo lo que cambia el documento (anexos, interruptores, color, fotos) se guarda en el plan al tocarlo y la vista previa se rearma sola. Mientras la vista previa no sea la de
 * los datos de hoy, o quede algo por guardar, Descargar y Enviar esperan (vigente.ts): nunca se baja ni se manda un documento distinto del que se ve.
 */
export function VistaPrevia({ planId, estado, onGuardado, panel }: {
  planId: string
  estado: EstadoPlan
  /** Tras guardar: el estado y la versión de contenido nuevos del plan (cambiar algo del documento de un plan aprobado lo devuelve a borrador). */
  onGuardado: (c: { estado: EstadoPlan; contenido_version: number }) => void
  panel?: (ctx: { anexos: Anexos; pdfUrl: string | null; bloqueo: string | null; datos: DatosPresupuesto; esperando: boolean; /** Justo antes de descargar: true si el documento sigue siendo el de hoy. */ alDescargar: () => Promise<boolean> }) => ReactNode
}) {
  const { clinicaId } = usePerfil()
  const [datos, setDatos] = useState<DatosPresupuesto | null | 'error'>(null)
  const [anexos, setAnexos] = useState<Anexos | null>(null)
  const [rep, setRep] = useState<ReporteDocumento | null>(null)
  const [pdf, setPdf] = useState<{ url: string; para: object } | null>(null)
  const [fallo, setFallo] = useState<boolean | string>(false) // texto = el motivo ya escrito para la persona (una imagen de un documento que no abre)
  const [pendientes, setPendientes] = useState(0)
  const [devuelto, setDevuelto] = useState(false)
  const [subiendo, setSubiendo] = useState<number | null>(null)
  const [recarga, setRecarga] = useState(0)
  // Un guardado falló y todavía no se relee la base: lo que se ve tiene un cambio que no quedó guardado.
  const [sinResincronizar, setSinResincronizar] = useState(false)
  // Los toques pueden llegar más rápido que los renders: se lee siempre lo último desde estas referencias.
  const anexosRef = useRef<Anexos | null>(null)
  const repRef = useRef<ReporteDocumento | null>(null)
  const pendientesRef = useRef(0)
  pendientesRef.current = pendientes
  const estadoRef = useRef(estado)
  estadoRef.current = estado
  const conocida = useRef<{ estado: string; contenido_version: number } | null>(null) // lo último que esta pantalla sabe del plan en la base
  const cola = useRef<Promise<unknown>>(Promise.resolve())
  const urlViva = useRef<string | null>(null)

  useEffect(() => {
    let vigente = true
    cargarDatos(planId, clinicaId)
      .then(async (d) => {
        const { data: p } = await supabase.from('planes').select('estado, contenido_version').eq('id', planId).maybeSingle()
        if (p) conocida.current = p as { estado: string; contenido_version: number }
        if (vigente) { anexosRef.current = d.anexos; repRef.current = d.reporte; setDatos(d); setAnexos(d.anexos); setRep(d.reporte); setSinResincronizar(false) } })
      .catch(() => { if (vigente) setDatos('error') })
    return () => { vigente = false }
  }, [planId, clinicaId, recarga])

  // Los datos de hoy: cualquier cambio crea un objeto nuevo, y por eso la vista previa vieja deja de valer.
  const insumos = useMemo(() => (datos && datos !== 'error' && anexos && rep ? { ...datos, anexos, reporte: rep } : null), [datos, anexos, rep])

  // El PDF se rearma cada vez que cambian los datos; la librería (pesada) se baja solo aquí. Un pequeño retraso junta varios toques seguidos en un solo armado.
  useEffect(() => {
    if (!insumos) return
    let vigente = true
    setFallo(false)
    const espera = setTimeout(() => {
      import('../../documento/generar')
        .then((m) => m.generarPdf(insumos))
        .then((blob) => {
          if (!vigente) return
          const url = URL.createObjectURL(blob)
          if (urlViva.current) URL.revokeObjectURL(urlViva.current)
          urlViva.current = url
          setPdf({ url, para: insumos })
        })
        .catch((e) => { if (vigente) setFallo(e instanceof ErrorImagenDocumento ? e.message : true) })
    }, 250)
    return () => { vigente = false; clearTimeout(espera) }
  }, [insumos])
  useEffect(() => () => { if (urlViva.current) URL.revokeObjectURL(urlViva.current) }, [])

  /** Compara con la base (consulta chica). Si el plan cambió en otra ventana: se relee todo, el estado se corrige y se avisa. Devuelve true si cambió. */
  const comprobarOtraVentana = useCallback(async (): Promise<boolean> => {
    if (!conocida.current || pendientesRef.current > 0) return false
    const { data } = await supabase.from('planes').select('estado, contenido_version').eq('id', planId).maybeSingle()
    if (!data || !cambioEnOtraVentana(conocida.current, data)) return false
    conocida.current = data as { estado: string; contenido_version: number }
    onGuardado(data as { estado: EstadoPlan; contenido_version: number })
    setSinResincronizar(true)
    setRecarga((n) => n + 1)
    avisar('Este plan cambió en otra ventana. Ya está al día.')
    return true
  }, [planId, onGuardado])
  // Al volver a esta pestaña se mira si el plan cambió mientras estaba en segundo plano.
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible') void comprobarOtraVentana() }
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('focus', alVolver)
    return () => { document.removeEventListener('visibilitychange', alVolver); window.removeEventListener('focus', alVolver) }
  }, [comprobarOtraVentana])

  const cambiarRep = useCallback((f: (r: ReporteDocumento) => ReporteDocumento) => { const n = f(repRef.current!); repRef.current = n; setRep(n) }, [])

  /** Los guardados van de a uno y en orden. Si uno falla se avisa y se vuelve a leer todo de la base: lo que se ve nunca queda distinto de lo guardado. */
  const encolar = useCallback((trabajo: () => Promise<boolean>) => {
    setPendientes((n) => n + 1)
    cola.current = cola.current.then(async () => {
      let bien = false
      try { bien = await trabajo() } catch { bien = false }
      if (!bien) { avisar('No se pudo guardar el cambio. Revise su internet e intente de nuevo.', true); setSinResincronizar(true); setRecarga((n) => n + 1); return }
      // La base decide el estado: un cambio en un plan aprobado lo devuelve a borrador y sube la versión del contenido.
      const { data } = await supabase.from('planes').select('estado, contenido_version').eq('id', planId).maybeSingle()
      if (!data) return
      conocida.current = data as { estado: string; contenido_version: number }
      if (data.estado !== estadoRef.current) setDevuelto(true)
      onGuardado(data as { estado: EstadoPlan; contenido_version: number })
    }).finally(() => setPendientes((n) => n - 1))
  }, [planId, onGuardado])

  const actualizarPlan = (cambios: Record<string, unknown>) => async () => {
    const { data, error } = await supabase.from('planes').update(cambios).eq('id', planId).select('id')
    return !error && !!data?.length
  }
  const actualizarFoto = (id: string, cambios: Record<string, unknown>) => async () => {
    const { data, error } = await supabase.from('plan_fotos').update(cambios).eq('id', id).select('id')
    return !error && !!data?.length
  }

  const acciones: AccionesContenido = {
    onOpcion: (id: IdInterruptor, valor: boolean) => {
      const opciones = { ...repRef.current!.opciones, [id]: valor }
      cambiarRep((r) => ({ ...r, opciones }))
      encolar(actualizarPlan({ reporte: opciones }))
    },
    onAnexo: (id, elegido) => {
      const nuevos = anexosRef.current!.map((x) => (x.id === id ? { ...x, elegido } : x))
      anexosRef.current = nuevos
      setAnexos(nuevos)
      encolar(actualizarPlan({ anexos_elegidos: nuevos.filter((x) => x.elegido).map((x) => x.id) }))
    },
    onColor: (hex) => { cambiarRep((r) => ({ ...r, color: hex })); encolar(actualizarPlan({ color_documento: hex })) },
    onFormato: (formato) => { cambiarRep((r) => ({ ...r, fotos: { ...r.fotos, formato } })); encolar(actualizarPlan({ fotos_formato: formato })) },
    onTitulo: (titulo) => { cambiarRep((r) => ({ ...r, fotos: { ...r.fotos, titulo: titulo || TITULO_FOTOS } })); encolar(actualizarPlan({ fotos_titulo: titulo || null })) },
    onLeyenda: (n, texto) => {
      const c = repRef.current!.fotos.casillas[n]
      if (!c) return
      cambiarRep((r) => ({ ...r, fotos: { ...r.fotos, casillas: r.fotos.casillas.map((x, i) => (i === n && x ? { ...x, descripcion: texto || null } : x)) } }))
      encolar(actualizarFoto(c.id, { descripcion: texto || null }))
    },
    onQuitar: (n) => {
      const c = repRef.current!.fotos.casillas[n]
      if (!c) return
      cambiarRep((r) => ({ ...r, fotos: { ...r.fotos, casillas: r.fotos.casillas.map((x, i) => (i === n ? null : x)) } }))
      encolar(actualizarFoto(c.id, { borrado_en: new Date().toISOString() }))
    },
    onFoto: async (n, archivo) => {
      // Desde que se elige el archivo la foto cuenta como pendiente: mientras se reduce no se puede enviar ni descargar sin ella.
      setPendientes((x) => x + 1)
      setSubiendo(n)
      const soltar = () => setPendientes((x) => x - 1)
      const r = await reducirFoto(archivo)
      if ('error' in r) { avisar(r.error, true); setSubiendo(null); soltar(); return }
      const dato = await blobADato(r.blob)
      encolar(async () => {
        try {
          const ruta = await subirFoto(clinicaId, planId, r.blob)
          if (!ruta) return false
          const actual = repRef.current!.fotos.casillas[n]
          const res = actual
            ? await supabase.from('plan_fotos').update({ ruta }).eq('id', actual.id).select('id').maybeSingle()
            : await supabase.from('plan_fotos').insert({ clinica_id: clinicaId, plan_id: planId, casilla: n, ruta }).select('id').maybeSingle()
          if (res.error || !res.data) return false
          const nueva: CasillaFoto = { id: res.data.id as string, ruta, dato, descripcion: actual?.descripcion ?? null }
          cambiarRep((x) => ({ ...x, fotos: { ...x.fotos, casillas: x.fotos.casillas.map((c, i) => (i === n ? nueva : c)) } }))
          return true
        } finally { setSubiendo(null) }
      })
      soltar() // encolar ya sumó su propio pendiente: no hay un instante sin ninguno
    },
  }

  if (datos === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos preparar el documento. Revise su internet e intente de nuevo.</p>
  if (!datos || !anexos || !rep) return <p className="text-secundario">Preparando el documento…</p>

  const vigente = vistaVigente(pdf?.para ?? null, insumos, pendientes, sinResincronizar)
  const sinPrecios = !montosVisibles(rep.opciones).anexos // los anexos llevan montos solo con los precios y el total prendidos
  const falta = faltaEnPreferencias(datos.clinica)
  // Un anexo elegido que aún dice "borrador" frena el envío: se corrige en Documentos, no hay botón para saltarlo. El de pago no cuenta sin precios: no sale en el papel.
  const queSale = sinPrecios ? anexos.filter((a) => a.clave !== 'opciones-pago') : anexos
  const conBorrador = anexosConBorrador(queSale, { clinica_direccion: datos.clinica.direccion, clinica_telefonos: datos.clinica.telefonos, clinica_correo: datos.clinica.correo }, !!datos.encargado)
  const bloqueo = conBorrador.length ? `El anexo «${conBorrador[0]}» todavía dice borrador. Corríjalo en Documentos antes de enviar.${conBorrador.length > 1 ? ` También: ${listaY(conBorrador.slice(1).map((t) => `«${t}»`))}.` : ''}` : null
  // Con los precios apagados, un monto escrito a mano en un anexo elegido seguiría saliendo: se avisa cuál.
  const montosEscritos = sinPrecios ? montosEscritosAMano({ anexos, items: datos.items, etapas: datos.etapas }) : []
  return (
    <>
    {devuelto && (
      <p role="status" className="mb-5 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
        Cambió el documento, así que el plan volvió a borrador: el doctor tiene que aprobarlo de nuevo antes de enviarlo.
      </p>
    )}
    {bloqueo && (
      <p role="alert" className="mb-5 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
        {bloqueo} <a href="#/documentos" className="font-medium underline">Ir a Documentos</a>
      </p>
    )}
    {falta.length > 0 && (
      <p role="status" className="mb-5 rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">
        Al documento le falta {listaY(falta)}. <a href="#/preferencias" className="font-medium underline">Complételo en Preferencias</a> para que salga completo.
      </p>
    )}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className={`${tarjeta} relative overflow-hidden lg:sticky lg:top-[calc(var(--alto-encabezado)+16px)]`}>
        {fallo ? (
          <p role="alert" className="m-4 rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">{typeof fallo === 'string' ? fallo : 'No se pudo armar el documento. Recargue la página e intente de nuevo.'}</p>
        ) : !pdf ? (
          <p className="p-6 text-secundario">Armando el documento…</p>
        ) : (
          <>
            <iframe title="Vista previa del documento" src={pdf.url} aria-busy={!vigente} className="h-[calc(100dvh-200px)] min-h-[560px] lg:h-[calc(100dvh-var(--alto-encabezado)-32px)] lg:max-h-[calc(100dvh-var(--alto-encabezado)-32px)] w-full border-0 block max-lg:hidden" />
            {!vigente && <p role="status" className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white/95 px-4 py-2 text-sm font-medium shadow-tarjeta max-lg:hidden">Actualizando la vista previa…</p>}
            <div className="flex flex-col items-start gap-3 p-5 lg:hidden">
              {vigente ? (
                <>
                  <p className="text-secundario">El documento está listo. Ábralo para revisarlo página por página.</p>
                  <a href={pdf.url} target="_blank" rel="noreferrer" className={botonPrincipal}>Ver PDF</a>
                </>
              ) : <p role="status" className="text-secundario">Actualizando el documento…</p>}
            </div>
          </>
        )}
      </div>
      <div className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--alto-encabezado)+16px)]">
        <ContenidoDocumento rep={rep} anexos={anexos} colorClinica={colorClinica(datos.clinica.color)} montosEscritos={montosEscritos} subiendo={subiendo} acciones={acciones} />
        {panel?.({ anexos, pdfUrl: vigente ? (pdf?.url ?? null) : null, bloqueo, datos: { ...datos, anexos, reporte: rep }, esperando: !vigente, alDescargar: async () => !(await comprobarOtraVentana()) })}
      </div>
    </div>
    </>
  )
}
