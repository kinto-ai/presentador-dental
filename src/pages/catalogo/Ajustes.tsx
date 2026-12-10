import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { guardar, rutaArchivo, verArchivo } from '../../lib/db'
import { marcarFallo, quitarFallo } from '../../lib/guardado'
import { fijarPreferenciasDePresentacion } from '../../lib/preferencias'
import { esNomenclatura, NOMENCLATURA_POR_DEFECTO, type Nomenclatura } from '../../lib/nomenclatura'
import { esMoneda, MONEDA_POR_DEFECTO } from '../../../supabase/functions/_shared/moneda.ts'
import { ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA } from '../../../supabase/functions/_shared/correo-plantilla.ts'
import { AVISO_MONEDA_NO_CONVIERTE } from '../../lib/monedas'
import { borradorDe, cambiosDe, COLOR_POR_DEFECTO, coloresParaElegir, hayCambios, hayCambiosEnAlgunaSeccion, lineaDeFaltantes, problemaDelLogo, problemasDe, type Borrador, type Clinica, type Problema, type Seccion } from '../../lib/preferenciasForm'
import { usePerfil } from '../../sesion'
import { avisar, avisarError, botonPrincipal, botonSecundario, campo, Interruptor } from '../../ui'
import { Ventana } from '../../components/Ventana'
import { CorreoAlPaciente, Idioma, Moneda, Numeracion } from './PreferenciasDePresentacion'

const COLUMNAS = 'nombre, contacto, correo, direccion, logo_path, color, texto_impuestos, vigencia_dias, prima_cuotas_pct, meses_cuotas, hoja, correos_ayuda, nomenclatura, moneda, correo_asunto, correo_cuerpo'
const SECCIONES: { id: Seccion; titulo: string; descripcion: string }[] = [
  { id: 'general', titulo: 'General', descripcion: 'Estos datos salen en el documento del paciente y en el consentimiento.' },
  { id: 'correo', titulo: 'Correo al paciente', descripcion: 'El texto del correo con el que el paciente recibe su plan.' },
  { id: 'documento', titulo: 'Documento y cuotas', descripcion: 'Cómo se arma el presupuesto que recibe el paciente.' },
  { id: 'avisos', titulo: 'Avisos', descripcion: 'Qué correos le llegan al doctor.' },
]
// Qué campos del borrador son de cada sección (para descartar solo lo de la sección que se está viendo).
const CAMPOS: Record<Seccion, (keyof Borrador)[]> = {
  general: ['nombre', 'direccion', 'contacto', 'correo', 'color', 'nomenclatura', 'moneda', 'logoNuevo'],
  correo: ['asunto', 'cuerpo'],
  documento: ['texto_impuestos', 'vigencia_dias', 'prima_cuotas_pct', 'meses_cuotas', 'hoja'],
  avisos: ['correos_ayuda'],
}
const IR_A_INICIO = '#/'

function Texto({ etiqueta, valor, onCambio, alSalir, error, ayuda, tipo = 'text', multilinea, placeholder, numerico }: {
  etiqueta: string; valor: string; onCambio: (v: string) => void; alSalir?: () => void; error?: string; ayuda?: string; tipo?: string; multilinea?: boolean; placeholder?: string; numerico?: boolean
}) {
  const id = useId()
  const comun = { id, value: valor, placeholder, 'aria-invalid': error ? true : undefined, 'aria-describedby': [error && `${id}e`, ayuda && `${id}a`].filter(Boolean).join(' ') || undefined }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-secundario">{etiqueta}</label>
      {multilinea
        ? <textarea {...comun} rows={4} className="min-h-24 w-full rounded-[12px] border border-campo bg-superficie px-3 py-2.5 leading-relaxed outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] disabled:border-linea disabled:bg-black/[0.03] disabled:text-secundario" onChange={(e) => onCambio(e.target.value)} onBlur={alSalir} />
        : <input {...comun} type={tipo} inputMode={numerico ? 'numeric' : undefined} className={campo} onChange={(e) => onCambio(e.target.value)} onBlur={alSalir} />}
      {error && <span id={`${id}e`} className="text-sm text-alerta">{error}</span>}
      {ayuda && <span id={`${id}a`} className="text-sm text-secundario">{ayuda}</span>}
    </div>
  )
}

/** Los 10 colores fijos, el color GUARDADO (si no es uno de ellos) y un selector de color libre (revisión, tercera pasada). El color solo sale en el documento que recibe el paciente. */
function Colores({ valor, guardado, onCambio }: { valor: string | null; guardado: string | null; onCambio: (hex: string) => void }) {
  const grupo = useId()
  const muestras = coloresParaElegir(guardado)
  const efectivo = (valor ?? COLOR_POR_DEFECTO).toUpperCase()
  const libre = !muestras.some((c) => c.hex === efectivo) // lo que se está probando no es ninguna muestra: lo marca el selector libre
  return (
    <div role="radiogroup" aria-labelledby={`${grupo}t`} className="flex flex-col gap-2">
      <span id={`${grupo}t`} className="text-sm text-secundario">Color de la clínica</span>
      <div className="flex flex-wrap items-center gap-1">
        {muestras.map((c) => {
          const marcado = c.hex === efectivo
          return (
            <label key={c.hex} title={`${c.nombre} ${c.hex}`} className="relative inline-flex size-11 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accion has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
              <input type="radio" name={grupo} className="sr-only" checked={marcado} aria-label={`${c.nombre} ${c.hex}`} onChange={() => onCambio(c.hex)} />
              <span aria-hidden="true" style={{ background: c.hex }} className={`inline-flex size-8 items-center justify-center rounded-full border border-black/10 ${marcado ? 'ring-2 ring-accion ring-offset-2' : ''}`}>
                {marcado && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.6))' }}><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
              </span>
            </label>
          )
        })}
        <label className={`ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-1 ${libre ? 'font-semibold' : ''}`}>
          <input type="color" aria-label="Otro color (selector de color libre)" value={efectivo.toLowerCase()} onChange={(e) => onCambio(e.target.value.toUpperCase())}
            className={`h-11 w-14 cursor-pointer rounded-[10px] border bg-superficie p-1 disabled:cursor-not-allowed disabled:opacity-60 ${libre ? 'border-accion ring-2 ring-accion ring-offset-2' : 'border-campo'}`} />
          <span className="text-sm text-secundario">Otro color</span>
          <span className="num text-sm text-secundario">{efectivo}</span>
        </label>
      </div>
      <span className="text-sm text-secundario">Se usa en el documento que recibe el paciente. {valor === null && 'Hoy se usa el color de fábrica.'}</span>
    </div>
  )
}

const mensajeDe = (p: Problema[], campoId: string) => p.find((x) => x.campo === campoId)?.mensaje

/** Preferencias: ventana de dos columnas (secciones a la izquierda, contenido a la derecha; en celular, una columna). Cerrarla es ir al tablero. */
export function VentanaDePreferencias({ soloLectura }: { soloLectura: boolean }) {
  const { clinicaId } = usePerfil()
  const [guardada, setGuardada] = useState<Clinica | null | 'error'>(null)
  const [borrador, setBorrador] = useState<Borrador | null>(null)
  const [seccion, setSeccion] = useState<Seccion>('general')
  const [guardando, setGuardando] = useState<Seccion | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [logo, setLogo] = useState<File | null>(null)
  const [logoVista, setLogoVista] = useState<string | null>(null)
  const [errorLogo, setErrorLogo] = useState<string | null>(null)
  const [tocados, setTocados] = useState<Set<string>>(new Set()) // un error de campo se ve recién al salir de él
  const monedaInicial = useRef<string | null>(null)
  const sinGuardarRef = useRef(false)
  const clave = useRef({}) // la marca en guardado.ts: mientras haya cambios sin guardar, App.tsx pregunta al cambiar de dirección o cerrar la pestaña
  const seguir = useRef<HTMLButtonElement>(null)
  const botonX = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    supabase.from('clinicas').select(COLUMNAS).eq('id', clinicaId).is('borrado_en', null).single().then(({ data, error }) => {
      if (error || !data) return setGuardada('error')
      const c = data as unknown as Clinica
      monedaInicial.current = c.moneda
      setGuardada(c)
      setBorrador(borradorDe(c, ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA))
    })
  }, [clinicaId])

  const datos = guardada && guardada !== 'error' && borrador ? { c: guardada, b: borrador } : null
  const sinGuardar = !!datos && !soloLectura && hayCambiosEnAlgunaSeccion(datos.c, datos.b)
  sinGuardarRef.current = sinGuardar
  useEffect(() => {
    const k = clave.current
    if (sinGuardar) marcarFallo(k); else quitarFallo(k)
    return () => quitarFallo(k)
  }, [sinGuardar])

  // Logo: el recién elegido (vista local) o el guardado (dirección firmada).
  const logoPath = datos?.c.logo_path ?? null
  useEffect(() => {
    if (logo) { const u = URL.createObjectURL(logo); setLogoVista(u); return () => URL.revokeObjectURL(u) }
    setLogoVista(null)
    if (logoPath) { let vivo = true; verArchivo(logoPath).then((u) => vivo && setLogoVista(u)); return () => { vivo = false } }
  }, [logo, logoPath])

  useEffect(() => { if (confirmando) seguir.current?.focus() }, [confirmando])

  function irAInicio() {
    quitarFallo(clave.current) // cerrar ya se decidió aquí: que App.tsx no vuelva a preguntar por el cambio de dirección
    window.location.hash = IR_A_INICIO
    // Si App.tsx frenó el cambio por OTRA marca pendiente y seguimos aquí con cambios, se vuelve a marcar (si se fue, el hash ya no es #/preferencias y no hace nada).
    setTimeout(() => { if (window.location.hash === '#/preferencias' && sinGuardarRef.current) marcarFallo(clave.current) }, 50)
  }
  /** Escape, clic afuera y la X. Con cambios sin guardar preguntan primero; con la pregunta abierta, Escape la cierra y sigue editando. */
  function pedirCerrar() {
    if (guardando) return
    if (confirmando) { setConfirmando(false); botonX.current?.focus(); return }
    if (sinGuardar) { setConfirmando(true); return }
    irAInicio()
  }

  if (guardada === null || guardada === 'error' || !datos) {
    return (
      <Ventana titulo="Preferencias" onCerrar={irAInicio}>
        <div className="flex flex-1 items-start justify-between gap-4 p-6">
          {guardada === 'error'
            ? <p role="alert" className="rounded-[10px] bg-alerta-fondo px-3 py-2 text-alerta">No pudimos cargar las preferencias. Revise su internet e intente de nuevo.</p>
            : <p role="status" className="text-secundario">Cargando preferencias…</p>}
          <button type="button" className={`${botonSecundario} shrink-0`} onClick={irAInicio}>Cerrar</button>
        </div>
      </Ventana>
    )
  }
  const { c, b } = datos
  const cambiar = (x: Partial<Borrador>) => setBorrador((antes) => ({ ...(antes as Borrador), ...x }))

  function descartar(s: Seccion) {
    const base = borradorDe(c, ASUNTO_DE_FABRICA, CUERPO_DE_FABRICA)
    setBorrador((antes) => ({ ...(antes as Borrador), ...Object.fromEntries(CAMPOS[s].map((k) => [k, base[k]])) }))
    if (s === 'general') { setLogo(null); setErrorLogo(null) }
  }

  async function guardarSeccion(s: Seccion) {
    if (guardando || problemasDe(s, b).length) return
    setGuardando(s)
    try {
      let logoRuta: string | undefined
      if (s === 'general' && logo) {
        logoRuta = rutaArchivo(clinicaId, 'logo', 'logo', logo)
        const { error } = await supabase.storage.from('clinica-archivos').upload(logoRuta, logo, { contentType: logo.type })
        if (error) return avisarError()
      }
      const cambios = cambiosDe(s, c, b, logoRuta)
      if (Object.keys(cambios).length) {
        if (!(await guardar('clinicas', clinicaId, cambios, true))) return avisarError()
        setGuardada((g) => ({ ...(g as Clinica), ...cambios } as Clinica))
      }
      if (s === 'general') {
        setLogo(null)
        cambiar({ logoNuevo: false })
        // Moneda y numeración valen para toda la pantalla desde el próximo dibujo; el nombre en el encabezado y los PDF ya armados no se rehacen (ver reporte).
        fijarPreferenciasDePresentacion({ nomenclatura: b.nomenclatura, moneda: b.moneda })
      }
      avisar('moneda' in cambios ? `Preferencias guardadas. ${AVISO_MONEDA_NO_CONVIERTE}` : 'Preferencias guardadas')
    } finally { setGuardando(null) }
  }

  function elegirLogo(f: File) {
    const problema = problemaDelLogo(f.name, f.type, f.size)
    setErrorLogo(problema)
    if (problema) return avisar(problema, true)
    setLogo(f)
    cambiar({ logoNuevo: true })
  }

  const p = problemasDe(seccion, b)
  const salir = (k: string) => setTocados((t) => (t.has(k) ? t : new Set(t).add(k)))
  const ver = (k: string) => (tocados.has(k) ? mensajeDe(p, k) : undefined)
  const info = SECCIONES.find((x) => x.id === seccion)!
  const contenido: Record<Seccion, ReactNode> = {
    general: (
      <>
        <div className="grid gap-5">
          <Texto etiqueta="Nombre de la clínica" valor={b.nombre} onCambio={(nombre) => cambiar({ nombre })} alSalir={() => salir('nombre')} error={ver('nombre')} />
          <Texto etiqueta="Dirección" valor={b.direccion} onCambio={(direccion) => cambiar({ direccion })} />
          <Texto etiqueta="Teléfonos de contacto" valor={b.contacto} onCambio={(contacto) => cambiar({ contacto })} placeholder="Ej.: 2556-0000 / 8888-0000" />
          <Texto etiqueta="Correo de la clínica" tipo="email" valor={b.correo} onCambio={(correo) => cambiar({ correo })} alSalir={() => salir('correo')} error={ver('correo')} ayuda="Aquí le responden los pacientes cuando reciben el plan." />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-secundario">Logo</span>
          <div className="flex items-center gap-4">
            {logoVista ? <img src={logoVista} alt={logo ? 'Logo nuevo, todavía sin guardar' : 'Logo de la clínica'} className="max-h-16 max-w-40 rounded-[8px] border border-linea object-contain p-1" /> : <span className="text-secundario">{c.logo_path ? 'Cargando…' : 'Todavía no hay logo.'}</span>}
            {!soloLectura && <label className={`${botonSecundario} ml-auto cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-accion`}>
              {c.logo_path || logo ? 'Cambiar logo' : 'Subir logo'}
              <input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={!!guardando} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) elegirLogo(f) }} />
            </label>}
          </div>
          {errorLogo && <span role="alert" className="text-sm text-alerta">{errorLogo}</span>}
          {!soloLectura && <span className="text-sm text-secundario">JPG o PNG, hasta 2 MB. {logo ? 'Se sube al tocar Guardar.' : 'Si no elige uno nuevo, se queda el que ya tiene.'}</span>}
        </div>
        <Colores valor={b.color} guardado={c.color} onCambio={(color) => cambiar({ color })} />
        <Numeracion valor={esNomenclatura(b.nomenclatura) ? b.nomenclatura : NOMENCLATURA_POR_DEFECTO} onCambiar={(n: Nomenclatura) => cambiar({ nomenclatura: n })} />
        <Moneda valor={esMoneda(b.moneda) ? b.moneda : MONEDA_POR_DEFECTO} inicial={monedaInicial.current ?? c.moneda} onCambiar={(moneda) => cambiar({ moneda })} error={mensajeDe(p, 'moneda')} />
        <Idioma />
      </>
    ),
    correo: <CorreoAlPaciente asunto={b.asunto} cuerpo={b.cuerpo} moneda={b.moneda} onAsunto={(asunto) => cambiar({ asunto })} onCuerpo={(cuerpo) => cambiar({ cuerpo })} />,
    documento: (
      <>
        <Texto etiqueta="Texto de impuestos" multilinea valor={b.texto_impuestos} onCambio={(texto_impuestos) => cambiar({ texto_impuestos })}
          placeholder="Ej.: Los montos indicados no incluyen el impuesto al valor agregado, que se aplicará por aparte cuando corresponda."
          ayuda="Sale al pie de los montos del documento. Falta confirmar con el doctor cómo debe decir." />
        <Texto etiqueta="Vigencia del presupuesto (días)" numerico valor={b.vigencia_dias} onCambio={(vigencia_dias) => cambiar({ vigencia_dias })} alSalir={() => salir('vigencia_dias')} error={ver('vigencia_dias')} ayuda="Por defecto 30 días. Cada presupuesto vence pasado este plazo." />
        <Texto etiqueta="Prima de la ortodoncia en cuotas (%)" numerico valor={b.prima_cuotas_pct} onCambio={(prima_cuotas_pct) => cambiar({ prima_cuotas_pct })} alSalir={() => salir('prima_cuotas_pct')} error={ver('prima_cuotas_pct')} ayuda="Por defecto 20%. Al escribir el precio total de una línea en cuotas, la prima se calcula con este porcentaje." />
        <Texto etiqueta="Meses de la ortodoncia en cuotas" numerico valor={b.meses_cuotas} onCambio={(meses_cuotas) => cambiar({ meses_cuotas })} alSalir={() => salir('meses_cuotas')} error={ver('meses_cuotas')} ayuda="Por defecto 24 meses. El resto del precio se reparte en este número de mensualidades." />
        <label className="flex flex-col gap-1.5">
          <span className="text-sm text-secundario">Tamaño de hoja del documento</span>
          <select className={campo} value={b.hoja} onChange={(e) => cambiar({ hoja: e.target.value })}>
            <option value="carta">Carta</option>
            <option value="a4">A4</option>
          </select>
          <span className="text-sm text-secundario">El PDF que recibe el paciente sale en este tamaño.</span>
        </label>
      </>
    ),
    avisos: (
      <Interruptor titulo="Recibir correos de ayuda para empezar" activo={b.correos_ayuda} onCambio={(correos_ayuda) => cambiar({ correos_ayuda })}
        ayuda="Le escribimos al doctor responsable de la clínica con los pasos para crear el primer plan, si todavía no hay ninguno. Apáguelo para no recibirlos." />
    ),
  }
  const hayAqui = hayCambios(seccion, c, b)

  return (
    <Ventana titulo="Preferencias" onCerrar={pedirCerrar}>
      <div inert={confirmando} className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav aria-label="Secciones de Preferencias" className="shrink-0 border-b border-linea p-3 sm:w-60 sm:border-b-0 sm:border-r sm:p-4">
          <p aria-hidden="true" className="hidden px-3 pb-3 pt-1 text-xl font-semibold sm:block">Preferencias</p>
          <ul className="flex gap-1 overflow-x-auto sm:flex-col sm:overflow-visible">
            {SECCIONES.map((x) => (
              <li key={x.id} className="shrink-0">
                <button type="button" aria-current={x.id === seccion ? 'page' : undefined} onClick={() => setSeccion(x.id)}
                  className={`flex min-h-11 w-full items-center gap-2 whitespace-nowrap rounded-[14px] px-3.5 text-left font-medium focus-visible:outline-offset-[-2px] ${x.id === seccion ? 'bg-white text-accion' : 'hover:bg-white/10'}`}>
                  {x.titulo}
                  {!soloLectura && hayCambios(x.id, c, b) && <><span aria-hidden="true" className="punto" /><span className="sr-only">(hay cambios sin guardar)</span></>}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-4 px-5 pb-2 pt-4 sm:px-7 sm:pt-6">
            <div>
              <h3 className="text-2xl font-semibold leading-tight">{info.titulo}</h3>
              <p className="mt-1 text-secundario">{info.descripcion} {soloLectura ? 'Los cambia el doctor; usted los puede ver.' : ''}</p>
            </div>
            <button ref={botonX} type="button" aria-label="Cerrar Preferencias" onClick={pedirCerrar} className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/15 active:scale-[0.97]">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>
          <fieldset disabled={soloLectura} className="flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-4 sm:px-7">{contenido[seccion]}</fieldset>
          {!soloLectura && (
            <footer className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-linea px-5 py-3 sm:px-7">
              <button type="button" className={botonPrincipal} disabled={p.length > 0 || !!guardando} onClick={() => void guardarSeccion(seccion)}>{guardando === seccion ? 'Guardando…' : 'Guardar'}</button>
              {hayAqui && <button type="button" className={botonSecundario} disabled={!!guardando} onClick={() => descartar(seccion)}>Descartar cambios</button>}
              {p.length > 0 && <span role="status" className="text-sm text-secundario">{lineaDeFaltantes(p)}</span>}
            </footer>
          )}
        </div>
      </div>
      {confirmando && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[rgba(0,12,60,0.5)] p-5">
          <div role="alertdialog" aria-modal="true" aria-labelledby="descartar-t" aria-describedby="descartar-d" className="w-full max-w-sm tinta-oscura rounded-[22px] border border-linea bg-white p-5 shadow-[0_24px_60px_rgba(0,12,60,0.28)]">
            <h3 id="descartar-t" className="text-lg font-semibold">¿Descartar los cambios?</h3>
            <p id="descartar-d" className="mt-2 text-secundario">Hay preferencias que no se han guardado. Si cierra ahora, se pierden.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={botonSecundario} onClick={irAInicio}>Descartar</button>
              <button ref={seguir} type="button" className={botonPrincipal} onClick={() => { setConfirmando(false); botonX.current?.focus() }}>Seguir editando</button>
            </div>
          </div>
        </div>
      )}
    </Ventana>
  )
}
