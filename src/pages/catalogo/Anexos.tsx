import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { usePerfil } from '../../sesion'
import { marcadoresDe, MARCADORES_ANEXO } from '../../documento/anexos'
import { esDocumentoGuardado, leerDocumento, serializar, tieneContenido, type Documento } from '../../documento/arbol'
import { FABRICA } from '../../documento/fabrica'
import { agruparDocumentos, nombreLibre, type DocumentoBiblioteca } from '../../lib/biblioteca'
import { buscarDocumentos, esBorradorDocumento, estaEditadoDocumento, hayCambios, MENSAJE_REPETIDO, problemaAlGuardar, puedeEliminarDocumento } from '../../lib/documentosFormato'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, Chip, Interruptor, tarjeta, useAvisoSiHayPendiente } from '../../ui'
import { EditorFormato, EditorTexto } from './EditorFormato'
import { VistaDocumento } from './VistaDocumento'

type Documento_ = DocumentoBiblioteca
const COLUMNAS = 'id, clave, titulo, texto, borrado_en'
const NUEVO = 'nuevo'

/** Un trozo de texto tal como se escribe. */
const K = ({ c }: { c: string }) => <code className="whitespace-nowrap rounded bg-black/5 px-1">{c}</code>
const llaves = (marcadores: readonly string[]) => marcadores.map((m) => `{{${m}}}`).join(', ')

/** Cómo se escribe cada tipo de documento, con los marcadores que se llenan solos. */
function Ayuda({ clave }: { clave: string | null }) {
  return (
    <details className="text-sm text-secundario">
      <summary className="cursor-pointer font-medium text-texto">Cómo se escribe</summary>
      <div className="mt-2 flex flex-col gap-2">
        {clave === 'opciones-pago' ? (
          <>
            <p>Cada opción es una línea <K c="### Nombre" /> seguida de una línea <K c="- texto: ..." />. Las líneas <K c="- estado: ..." /> y lo que está arriba de la primera opción son notas y no salen en el papel.</p>
            <p>Se llenan solos, en cualquier opción: {llaves(marcadoresDe(''))}. En «Ortodoncia en cuotas», además: {llaves(marcadoresDe('Ortodoncia en cuotas').slice(2))}. En «Qué incluye cada pago»: {llaves(marcadoresDe('Qué incluye cada pago').slice(2))}.</p>
            <p>Algunas opciones las acomoda el sistema según el plan: «Ortodoncia en cuotas» sale una vez por cada línea de cuotas y no sale si el plan no tiene; «Qué incluye cada pago» solo sale si la línea de cuotas trae una nota (esa nota es <K c="{{detalle}}" />); «Lo que se cobra por aparte» solo sale si hay cuotas. Una opción nueva sale siempre.</p>
            <p>«Vigencia del presupuesto» y «El precio puede cambiar» no salen en este documento: salen en la sección Condiciones del plan. Si las borra, el plan usa el texto de fábrica.</p>
          </>
        ) : (
          <>
            <p>La barra de arriba pone el formato: negrita, cursiva, subrayado, tachado, color, resaltado, tamaño, alineación, listas, sangría, cita, tabla, imagen y línea. En «Vista previa» se ve cómo sale en el papel, igual que en el PDF.</p>
            <p>El menú «Insertar dato» pone un dato que se llena solo en cada plan: {llaves(MARCADORES_ANEXO)}. Un marcador mal escrito no se guarda.</p>
            <p>La «Nota interna» es un recuadro para usted: no sale en el papel. Las imágenes deben ser JPG o PNG de hasta 5 MB.</p>
            <p>Las líneas de la persona encargada se quitan si el paciente es adulto, y la línea de teléfonos, dirección o correo se quita si ese dato no está en Preferencias.</p>
            <p>El interruptor «Borrador» marca el documento como no listo: mientras esté prendido, un plan que lo lleve no se puede enviar. Si el texto todavía dice «borrador», tampoco se puede enviar aunque el interruptor esté apagado.</p>
          </>
        )}
      </div>
    </details>
  )
}

/**
 * Documentos: la biblioteca de textos que se pueden sumar al documento del paciente. Los cambia solo el doctor (la base también lo exige).
 * Un cambio vale para los documentos que se armen desde ahora; un plan ya enviado conserva el PDF con el texto con el que salió.
 */
export function Anexos({ soloLectura }: { soloLectura: boolean }) {
  const { clinicaId } = usePerfil()
  const [lista, setLista] = useState<Documento_[] | null | 'error'>(null)
  const [busqueda, setBusqueda] = useState('')
  const [elegido, setElegido] = useState<string | null>(null)
  const sucio = useRef(false)

  useEffect(() => {
    supabase.from('anexos').select(COLUMNAS).eq('clinica_id', clinicaId).order('creado_en')
      .then(({ data, error }) => setLista(error ? 'error' : (data as Documento_[])))
  }, [clinicaId])

  if (lista === 'error') return <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar los documentos. Revise su internet e intente de nuevo.</p>
  if (!lista) return null

  const puedeSalir = () => !sucio.current || window.confirm('Tiene cambios sin guardar en este documento. ¿Quiere descartarlos?')
  const elegir = (id: string | null) => { if (!puedeSalir()) return; sucio.current = false; setElegido(id) }
  const poner = (d: Documento_) => setLista((l) => (l as Documento_[]).map((x) => (x.id === d.id ? d : x)))
  const sumado = (d: Documento_) => { sucio.current = false; setLista((l) => [...(l as Documento_[]), d]); setElegido(d.id) }

  const activos = lista.filter((d) => !d.borrado_en)
  const archivados = lista.filter((d) => d.borrado_en)
  const visiblesActivos = buscarDocumentos(activos, busqueda)
  const visiblesArchivados = buscarDocumentos(archivados, busqueda)
  const actual = lista.find((d) => d.id === elegido) ?? null
  const hayDetalle = elegido === NUEVO || actual !== null

  return (
    <div className="flex flex-col gap-5">
      <p className="text-secundario sm:max-w-3xl">
        Los documentos que se pueden sumar al documento del paciente; en cada plan se elige cuáles van. {soloLectura ? 'Los cambia el doctor; usted los puede ver.' : 'Un cambio vale para los documentos que se armen desde ahora: un plan ya enviado conserva su PDF.'}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section aria-label="Biblioteca de documentos" className={`${tarjeta} flex flex-col gap-3 p-4 sm:p-5 ${hayDetalle ? 'max-lg:hidden' : ''}`}>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-secundario">Buscar un documento</span>
            <input type="search" className={campo} placeholder="Título o palabras del texto" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </label>
          {!soloLectura && <button type="button" className={botonPrincipal} onClick={() => elegir(NUEVO)}>Nuevo documento</button>}
          <p role="status" className="text-sm text-secundario">
            {busqueda.trim() ? `${visiblesActivos.length + visiblesArchivados.length} con esas palabras` : `${activos.length} activos${archivados.length ? `, ${archivados.length} archivados` : ''}`}
          </p>
          {visiblesActivos.length + visiblesArchivados.length === 0 && <p className="py-4 text-secundario">No hay ningún documento con esas palabras.</p>}
          <div className="-mx-2 flex max-h-[calc(100dvh-380px)] min-h-40 flex-col gap-4 overflow-y-auto">
            {agruparDocumentos(visiblesActivos).map(([grupo, docs]) => (
              <section key={grupo} aria-label={grupo}>
                <h2 className="px-3 pb-1 text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">{grupo}</h2>
                <ul>{docs.map((d) => <Fila key={d.id} d={d} elegido={d.id === elegido} onElegir={() => elegir(d.id)} />)}</ul>
              </section>
            ))}
            {visiblesArchivados.length > 0 && (
              <section aria-label="Archivados">
                <h2 className="px-3 pb-1 text-[0.8rem] font-semibold uppercase tracking-wide text-secundario">Archivados</h2>
                <ul>{visiblesArchivados.map((d) => <Fila key={d.id} d={d} elegido={d.id === elegido} onElegir={() => elegir(d.id)} />)}</ul>
              </section>
            )}
          </div>
        </section>

        <section aria-label="Documento" className={`${tarjeta} p-5 sm:p-6 ${hayDetalle ? '' : 'max-lg:hidden'}`}>
          {elegido === NUEVO ? <NuevoDocumento key="nuevo" lista={lista} onSumado={sumado} onVolver={() => elegir(null)} sucio={sucio} />
            : actual ? <Detalle key={actual.id} d={actual} lista={lista} soloLectura={soloLectura} sucio={sucio} onCambio={poner} onSumado={sumado} onVolver={() => elegir(null)} />
              : <p className="text-secundario">Elija un documento de la lista para verlo{soloLectura ? '' : ' o cambiarlo'}.</p>}
        </section>
      </div>
    </div>
  )
}

function Fila({ d, elegido, onElegir }: { d: Documento_; elegido: boolean; onElegir: () => void }) {
  const editado = d.clave !== null && estaEditadoDocumento(d.texto, FABRICA[d.clave], d.clave)
  return (
    <li>
      <button type="button" aria-current={elegido ? 'true' : undefined} onClick={onElegir}
        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left transition duration-100 hover:bg-black/[0.04] ${elegido ? 'bg-info-fondo' : ''}`}>
        <span className="min-w-0"><span className="block font-medium">{d.titulo}</span><span className="block text-sm text-secundario">{d.clave ? (editado ? 'De fábrica, editado' : 'De fábrica') : 'Propio'}</span></span>
        {d.borrado_en ? <Chip>Archivado</Chip> : esBorradorDocumento(d.texto) ? <Chip tono="aviso">Borrador</Chip> : <Chip tono="exito">Listo</Chip>}
      </button>
    </li>
  )
}

const PIDE: Record<string, string> = { nombre: 'el nombre', contenido: 'el contenido' }
/** Lo que falta para poder guardar (regla: nombre y contenido obligatorios). */
const faltaPara = (titulo: string, contenido: boolean) => [!titulo.trim() && 'nombre', !contenido && 'contenido'].filter((x): x is string => !!x).map((x) => PIDE[x])
const Falta = ({ cosas }: { cosas: string[] }) => (cosas.length > 0 ? <p role="status" className="text-sm text-secundario">Falta: {cosas.join(' y ')}.</p> : null)
const Pestanas = ({ ver, setVer }: { ver: 'texto' | 'vista'; setVer: (v: 'texto' | 'vista') => void }) => (
  <div role="tablist" aria-label="Texto o vista previa" className="vidrio inline-flex self-start rounded-full p-1">
    {([['texto', 'Texto'], ['vista', 'Vista previa']] as const).map(([clave, rotulo]) => (
      <button key={clave} role="tab" aria-selected={ver === clave} onClick={() => setVer(clave)}
        className={`h-10 rounded-full px-5 text-[0.95rem] font-semibold transition duration-100 active:scale-[0.97] ${ver === clave ? 'bg-accion text-white shadow-[0_3px_8px_rgba(0,60,170,0.28)]' : 'text-[#26262A] hover:bg-white/50'}`}>{rotulo}</button>
    ))}
  </div>
)
/** El interruptor «Borrador» y, si lo apagó pero el texto todavía lo dice, el aviso de por qué sigue frenando el envío. */
function Borrador({ doc, editable, alCambiar }: { doc: Documento; editable: boolean; alCambiar: (b: boolean) => void }) {
  const diceBorrador = !doc.borrador && esBorradorDocumento(serializar({ ...doc, borrador: false }))
  return (
    <div className="flex flex-col gap-2">
      {editable
        ? <Interruptor titulo="Borrador" ayuda="Prendido: un plan que lleve este documento no se puede enviar." activo={doc.borrador === true} onCambio={alCambiar} />
        : doc.borrador && <p className="text-sm text-secundario">Marcado como borrador.</p>}
      {diceBorrador && <p role="status" className="rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">El texto todavía dice «borrador» o «revisión del Dr.»: mientras lo diga, un plan que lleve este documento no se puede enviar. Bórrelo del texto.</p>}
    </div>
  )
}

function Detalle({ d, lista, soloLectura, sucio, onCambio, onSumado, onVolver }: {
  d: Documento_; lista: Documento_[]; soloLectura: boolean; sucio: { current: boolean }
  onCambio: (d: Documento_) => void; onSumado: (d: Documento_) => void; onVolver: () => void
}) {
  const { clinicaId, clinicaNombre } = usePerfil()
  const esPago = d.clave === 'opciones-pago' // las opciones de pago no entran al editor visual: siguen con su formulario y su markdown
  const [titulo, setTitulo] = useState(d.titulo)
  const [textoPago, setTextoPago] = useState(d.texto)
  const [doc, setDoc] = useState<Documento>(() => leerDocumento(d.texto, clinicaId))
  const [seTira, setSeTira] = useState(false) // el editor tiene algo que no se guardaría (arbol.ts, contenidoPerdido)
  const [version, setVersion] = useState(0) // cambia cuando el documento se reemplaza de golpe (descartar, texto de fábrica): el editor se arma de nuevo
  const [ver, setVer] = useState<'texto' | 'vista'>('texto')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const archivado = !!d.borrado_en
  // Lo guardado, en su forma canónica: un documento de antes (markdown) no cuenta como cambiado solo por abrirlo en el editor.
  const texto = esPago ? textoPago.trim() : serializar(doc)
  const cambiado = titulo.trim() !== d.titulo || (esPago ? texto !== d.texto.trim() : hayCambios(d.texto, doc, clinicaId))
  const editable = !soloLectura && !archivado
  const falta = faltaPara(titulo, esPago ? !!textoPago.trim() : tieneContenido(doc))
  sucio.current = cambiado
  useAvisoSiHayPendiente(cambiado)
  useEffect(() => () => { sucio.current = false }, [sucio])

  /** Cambia la fila. Dos documentos activos no llevan el mismo nombre (la base lo rechaza con 23505). */
  async function cambiar(cambios: Partial<Pick<Documento_, 'titulo' | 'texto' | 'borrado_en'>>, aviso = 'Guardado'): Promise<boolean> {
    setGuardando(true)
    const { data, error: fallo } = await supabase.from('anexos').update(cambios).eq('id', d.id).select(COLUMNAS).single()
    setGuardando(false)
    if (fallo?.code === '23505') { setError(MENSAJE_REPETIDO); return false }
    if (fallo || !data) { avisarError(); return false }
    setError(''); avisar(aviso); onCambio(data as Documento_)
    return true
  }

  async function guardarCambios() {
    const t = titulo.trim()
    const revision = problemaAlGuardar({ titulo: t, clave: d.clave, texto, repetido: false })
    if (revision) return setError(revision)
    if (await cambiar({ titulo: t, texto })) { setTitulo(t); if (esPago) setTextoPago(texto) }
  }

  async function duplicar() {
    const nombre = nombreLibre(d.titulo, lista, 'copia')
    const { data, error: fallo } = await supabase.from('anexos').insert({ clinica_id: clinicaId, titulo: nombre, texto: d.texto }).select(COLUMNAS).single()
    if (fallo || !data) return avisarError()
    avisar('Documento duplicado')
    onSumado(data as Documento_)
  }

  /** La pantalla cambia cuando la base confirma: si el guardado falla, el texto sigue como estaba. */
  async function volverAFabrica() {
    if (!window.confirm(`¿Volver al texto de fábrica de «${d.titulo}»? Se pierde lo que se cambió en el texto.`)) return
    const fabrica = FABRICA[d.clave!].trim()
    if (await cambiar({ texto: fabrica })) { setTextoPago(fabrica); setDoc(leerDocumento(fabrica, clinicaId)); setSeTira(false); setVersion((v) => v + 1) }
  }

  function descartar() { setTitulo(d.titulo); setTextoPago(d.texto); setDoc(leerDocumento(d.texto, clinicaId)); setSeTira(false); setVersion((v) => v + 1); setError('') }

  /** Si otro documento activo ya usa el nombre, vuelve con un número al final (como Duplicar): archivado el nombre no se puede cambiar, y sin esto no habría cómo reactivarlo. */
  async function reactivar() {
    const nombre = nombreLibre(d.titulo, lista)
    if (await cambiar(nombre === d.titulo ? { borrado_en: null } : { borrado_en: null, titulo: nombre }, nombre === d.titulo ? 'Documento reactivado' : `Documento reactivado como «${nombre}»`)) setTitulo(nombre)
  }

  // Prendido el interruptor pero con el texto ya limpio: el motivo es el interruptor, no el texto.
  const soloInterruptor = !esPago && esDocumentoGuardado(d.texto) && !esBorradorDocumento(serializar({ ...leerDocumento(d.texto, clinicaId), borrador: false }))
  const deFabrica = d.clave !== null && FABRICA[d.clave] !== undefined
  const editadoDeFabrica = deFabrica && estaEditadoDocumento(d.texto, FABRICA[d.clave!], d.clave)
  return (
    <div className="flex flex-col gap-4">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-accion lg:hidden" onClick={onVolver}>← Volver a la lista</button>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">{d.titulo}</h2>
        <Chip>{d.clave ? (editadoDeFabrica ? 'De fábrica, editado' : 'De fábrica') : 'Propio'}</Chip>
        {archivado ? <Chip>Archivado</Chip> : esBorradorDocumento(d.texto) ? <Chip tono="aviso">Borrador</Chip> : <Chip tono="exito">Listo</Chip>}
      </div>
      {!archivado && esBorradorDocumento(d.texto) && (soloInterruptor
        ? <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">Este documento está marcado como borrador (el interruptor «Borrador» está prendido). Un plan que lo lleve no se puede enviar hasta que se apague{soloLectura ? ' (lo hace el doctor)' : ''}.</p>
        : <p className="rounded-[10px] bg-aviso-fondo px-3.5 py-2.5 text-sm text-aviso">Este documento todavía dice borrador. Un plan que lo lleve no se puede enviar hasta que se quite el aviso{soloLectura ? ' (lo hace el doctor)' : ''}.</p>)}
      {archivado && <p className="rounded-[10px] bg-neutro-fondo px-3.5 py-2.5 text-sm text-neutro">Archivado: ya no se ofrece en los planes. Los planes ya enviados conservan su PDF.{soloLectura ? '' : ' Reactívelo para poder cambiarlo.'}</p>}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Nombre del documento</span>
        <input className={campo} value={titulo} readOnly={!editable} onChange={(e) => { setTitulo(e.target.value); setError('') }} />
      </label>

      <Pestanas ver={ver} setVer={setVer} />
      {ver === 'texto'
        ? esPago
          ? <EditorTexto valor={textoPago} onChange={(t) => { setTextoPago(t); setError('') }} soloLectura={!editable} etiqueta="Texto del documento" />
          : <EditorFormato key={version} valor={doc} alCambiar={(n, tira) => { setDoc((a) => ({ ...n, ...(a.borrador ? { borrador: true } : {}) })); setSeTira(tira); setError('') }} soloLectura={!editable} clinicaId={clinicaId} etiqueta="Contenido del documento" />
        : <VistaDocumento titulo={titulo.trim() || d.titulo} texto={texto} clave={d.clave} clinicaNombre={clinicaNombre} clinicaId={clinicaId} />}
      {!esPago && <Borrador doc={doc} editable={editable} alCambiar={(b) => { setDoc((a) => ({ ...a, borrador: b ? true : undefined })); setError('') }} />}
      <Ayuda clave={d.clave} />
      {error && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
      {!soloLectura && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {editable && <button type="button" className={botonPrincipal} disabled={!cambiado || guardando || falta.length > 0 || seTira} onClick={() => void guardarCambios()}>{guardando ? 'Guardando…' : 'Guardar'}</button>}
            {editable && cambiado && <button type="button" className={botonSecundario} onClick={descartar}>Descartar cambios</button>}
            {editable && deFabrica && (
              <button type="button" className={botonSecundario} disabled={!estaEditadoDocumento(texto, FABRICA[d.clave!], d.clave) || guardando}
                onClick={() => void volverAFabrica()}>
                Volver al texto de fábrica
              </button>
            )}
            {!esPago && <button type="button" className={botonSecundario} onClick={() => void duplicar()}>Duplicar</button>}
            {archivado
              ? <button type="button" className={botonSecundario} onClick={() => void reactivar()}>Reactivar</button>
              : puedeEliminarDocumento({ id: d.id, clave: d.clave }) && <button type="button" className={botonSecundario}
                onClick={() => { if (window.confirm(`¿Archivar «${d.titulo}»? Deja de ofrecerse en los planes. Los planes ya enviados conservan su PDF. Después se puede reactivar.`)) void cambiar({ borrado_en: new Date().toISOString() }, 'Documento archivado') }}>Archivar</button>}
          </div>
          {editable && cambiado && <Falta cosas={falta} />}
          {editable && seTira && <AvisoSeTira />}
          {deFabrica && !archivado && <p className="text-sm text-secundario">Los documentos de fábrica no se pueden eliminar; sí se pueden editar y volver a su texto original.</p>}
        </div>
      )}
    </div>
  )
}

const AvisoSeTira = () => <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">Parte del contenido no se puede guardar (por ejemplo, algo pegado de otro programa o una imagen que no es de esta clínica). Revise «Vista previa», quite o vuelva a escribir esa parte con la barra, y podrá guardar.</p>

const DOCUMENTO_VACIO: Documento = { type: 'doc', content: [{ type: 'paragraph' }] }

function NuevoDocumento({ lista, onSumado, onVolver, sucio }: { lista: Documento_[]; onSumado: (d: Documento_) => void; onVolver: () => void; sucio: { current: boolean } }) {
  const { clinicaId, clinicaNombre } = usePerfil()
  const [titulo, setTitulo] = useState('')
  const [doc, setDoc] = useState<Documento>(DOCUMENTO_VACIO)
  const [seTira, setSeTira] = useState(false)
  const [ver, setVer] = useState<'texto' | 'vista'>('texto')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const hayContenido = tieneContenido(doc)
  const escrito = !!(titulo.trim() || hayContenido)
  const falta = faltaPara(titulo, hayContenido)
  sucio.current = escrito
  useAvisoSiHayPendiente(escrito)
  useEffect(() => () => { sucio.current = false }, [sucio])

  async function sumar() {
    const t = titulo.trim()
    const texto = serializar(doc)
    const revision = problemaAlGuardar({ titulo: t, clave: null, texto, repetido: lista.some((x) => !x.borrado_en && x.titulo.toLowerCase() === t.toLowerCase()) })
    if (revision) return setError(revision)
    setGuardando(true)
    const { data, error: fallo } = await supabase.from('anexos').insert({ clinica_id: clinicaId, titulo: t, texto }).select(COLUMNAS).single()
    setGuardando(false)
    if (fallo || !data) return setError(fallo?.code === '23505' ? MENSAJE_REPETIDO : 'No se pudo guardar. Revise su internet e intente de nuevo.')
    avisar('Documento sumado')
    onSumado(data as Documento_)
  }

  return (
    <div className="flex flex-col gap-4">
      <button type="button" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-accion lg:hidden" onClick={onVolver}>← Volver a la lista</button>
      <h2 className="text-xl font-semibold">Nuevo documento</h2>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">Nombre del documento</span>
        <input className={campo} placeholder="Ej.: Cuidados después de la endodoncia" value={titulo} onChange={(e) => { setTitulo(e.target.value); setError('') }} />
      </label>
      <Pestanas ver={ver} setVer={setVer} />
      {ver === 'texto'
        ? <EditorFormato valor={doc} alCambiar={(n, tira) => { setDoc((a) => ({ ...n, ...(a.borrador ? { borrador: true } : {}) })); setSeTira(tira); setError('') }} soloLectura={false} clinicaId={clinicaId} etiqueta="Contenido del documento" />
        : <VistaDocumento titulo={titulo.trim() || 'Nuevo documento'} texto={serializar(doc)} clave={null} clinicaNombre={clinicaNombre} clinicaId={clinicaId} />}
      <Borrador doc={doc} editable alCambiar={(b) => { setDoc((a) => ({ ...a, borrador: b ? true : undefined })); setError('') }} />
      <Ayuda clave={null} />
      {error && <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-sm text-alerta">{error}</p>}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={botonSecundario} onClick={onVolver}>Cancelar</button>
          <button type="button" className={botonPrincipal} disabled={guardando || falta.length > 0 || seTira} onClick={() => void sumar()}>{guardando ? 'Guardando…' : 'Guardar documento'}</button>
        </div>
        <Falta cosas={falta} />
        {seTira && <AvisoSeTira />}
      </div>
    </div>
  )
}
