import { Component, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { formatearMonto } from './lib/montos'
import { reemplaza, type Aviso } from './lib/avisos'
import { MAX_PRECIO, MENSAJE_NEGATIVO, limpiarMonto, problemaDeMonto, crearCerrojo, marcarFallo, pendienteTrasEscribir, pendienteTrasSalir, quitarFallo, salirDelCampo, salirDelPrecio } from './lib/guardado'

export const boton = 'inline-flex h-11 items-center justify-center rounded-full px-5 font-semibold transition duration-100 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100'
/** Principal: cobalto sólido sobre la hoja. Sobre la foto o dentro de vidrio, index.css lo pasa a cápsula blanca con texto cobalto (una sola acción principal por pantalla). */
export const botonPrincipal = `boton-principal ${boton} bg-accion text-white hover:bg-accion-oscuro active:bg-accion-oscuro`
/** Secundario: blanco con borde fino. Sobre vidrio o foto, index.css lo pasa a translúcido con texto blanco. */
export const botonSecundario = `boton-secundario ${boton} border border-linea bg-superficie text-texto hover:bg-black/[0.04] active:bg-black/[0.07]`
export const campo = 'h-11 w-full rounded-[12px] border border-campo bg-superficie px-3 outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] disabled:border-linea disabled:bg-black/[0.03] disabled:text-secundario'
/** Bloque de trabajo: blanco, plano (sin sombra), radio 18 y borde de línea. Lo denso (tablas, formularios, precios) va aquí y no sobre vidrio.
 *  Las clases `tarjeta`, `boton-principal` y `boton-secundario` son marcas para index.css: sobre la foto (.sobre-foto) la tarjeta pasa a vidrio y los botones a blanco o translúcido. */
export const tarjeta = 'tarjeta rounded-tarjeta border border-linea bg-superficie'

/** Pie de cada pantalla: vacío. Si quiere una firma propia, devuelva aquí un <p>. */
export const PiePagina = () => null

/** Ancho de página del sistema A: 1312 px de contenido más 64 de margen a cada lado (16 en celular, 32 en tableta). Lo comparten el renglón de arriba, la hoja y la barra de abajo. */
export const anchoPagina = 'max-w-[calc(1312px+8rem)] px-4 sm:px-8 xl:px-16'

/**
 * Una barra fija de abajo (Valores, paso Plan en celular) avisa su alto con --barra-abajo para que el aviso flotante y el final de la pantalla
 * queden siempre por encima, tenga la barra uno o tres renglones. Devuelve la referencia que va en la cápsula de la barra.
 */
export function useBarraAbajo() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const raiz = document.documentElement.style
    const medir = () => raiz.setProperty('--barra-abajo', el.offsetHeight > 0 ? `${el.offsetHeight + 12}px` : '0px') // 12 px = lo que la barra se separa del borde
    medir()
    const mide = new ResizeObserver(medir)
    mide.observe(el)
    return () => { mide.disconnect(); raiz.removeProperty('--barra-abajo') }
  })
  return ref
}

/** Cápsula de vidrio fija abajo, con los mismos bordes laterales que la hoja de contenido. Vidrio grueso: pasa sobre la hoja clara. `oculta` son clases que la esconden (p. ej. lg:hidden). */
export function BarraAbajo({ children, oculta = '' }: { children: ReactNode; oculta?: string }) {
  const ref = useBarraAbajo()
  return (
    <div className={`pointer-events-none fixed inset-x-0 bottom-3 z-10 print:hidden ${oculta}`}>
      <div className={`mx-auto ${anchoPagina}`}>
        <div ref={ref} className="vidrio-menu pointer-events-auto flex items-center justify-between gap-3 rounded-[28px] py-2 pl-5 pr-2">{children}</div>
      </div>
    </div>
  )
}


/** Aviso breve abajo en el centro ("Guardado"). Se llama desde cualquier parte; <Avisos /> lo muestra. */
export function avisar(texto: string, error = false) {
  window.dispatchEvent(new CustomEvent<Aviso>('aviso', { detail: { texto, error } }))
}
export const avisarError = () => avisar('No se pudo guardar. Revise su internet e intente de nuevo.', true)

export function Avisos() {
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const reloj = useRef<number>(undefined)
  const visible = useRef<Aviso | null>(null)
  useEffect(() => {
    const alAvisar = (e: Event) => {
      const nuevo = (e as CustomEvent<Aviso>).detail
      if (!reemplaza(visible.current, nuevo)) return
      visible.current = nuevo
      setAviso(nuevo)
      window.clearTimeout(reloj.current)
      reloj.current = window.setTimeout(() => { visible.current = null; setAviso(null) }, Math.max(2200, 1200 + nuevo.texto.length * 55)) // un aviso largo se alcanza a leer entero
    }
    window.addEventListener('aviso', alAvisar)
    return () => window.removeEventListener('aviso', alAvisar)
  }, [])
  return (
    <div aria-live="polite" style={{ bottom: 'calc(var(--barra-abajo, 0px) + 1.75rem)' }} className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4 print:hidden">
      {aviso && (
        <p role="status" className={`materializar vidrio-menu flex min-h-11 items-center rounded-full px-5 py-2 text-center text-[0.95rem] font-semibold [transform-origin:bottom_center] ${aviso.error ? 'border-alerta/30 bg-alerta-fondo text-alerta' : 'text-texto'}`}>{aviso.texto}</p>
      )}
    </div>
  )
}

/** Un interruptor de prender y apagar (role="switch"): el nombre es el título, la ayuda lo describe. Toda la fila es el botón (44 px de alto) y no se desactiva: guardando, el padre ignora el toque para no perder el foco del teclado. */
export function Interruptor({ titulo, ayuda, activo, onCambio, sangria = false }: { titulo: string; ayuda?: string; activo: boolean; onCambio: (valor: boolean) => void; sangria?: boolean }) {
  const id = useId()
  return (
    <button type="button" role="switch" aria-checked={activo} aria-labelledby={`${id}t`} aria-describedby={ayuda ? `${id}a` : undefined} onClick={() => onCambio(!activo)}
      className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-[12px] py-1 text-left outline-none focus-visible:shadow-[0_0_0_3px_rgba(13,52,183,0.35)] ${sangria ? 'pl-5' : ''}`}>
      <span className="min-w-0">
        <span id={`${id}t`} className="block font-medium">{titulo}</span>
        {ayuda && <span id={`${id}a`} className="block text-sm text-secundario">{ayuda}</span>}
      </span>
      <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-150 motion-reduce:transition-none ${activo ? 'bg-accion' : 'bg-[#8A9199]'}`}>
        <span className={`absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] transition-transform duration-150 motion-reduce:transition-none ${activo ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  )
}

export function Chip({ children, tono = 'neutro' }: { children: ReactNode; tono?: 'neutro' | 'info' | 'aviso' | 'exito' | 'alerta' }) {
  const colores = { neutro: 'bg-neutro-fondo text-neutro', info: 'bg-info-fondo text-info', aviso: 'bg-aviso-fondo text-aviso', exito: 'bg-exito-fondo text-exito', alerta: 'bg-alerta-fondo text-alerta' }
  return <span className={`inline-flex h-[26px] items-center whitespace-nowrap rounded-full px-2.5 text-[0.8rem] font-semibold ${colores[tono]}`}>{children}</span>
}

/** Anota que este campo tiene algo sin guardar mientras `pendiente` sea true; la pantalla avisa antes de cerrarse o de cambiar de ruta. */
export function useAvisoSiHayPendiente(pendiente: boolean) {
  const [clave] = useState(() => ({}))
  useEffect(() => {
    if (pendiente) marcarFallo(clave)
    return () => quitarFallo(clave)
  }, [pendiente, clave])
}

type PropsCampo = {
  etiqueta: string
  valor: string | null
  /** Devuelve true si se guardó (el aviso "Guardado" lo da quien guarda). */
  onGuardar: (nuevo: string | null) => Promise<boolean>
  tipo?: string
  multilinea?: boolean
  requerido?: boolean
  validar?: (texto: string) => string | null
  ayuda?: string
  placeholder?: string
  /** Campo bajo en listas: 2 filas en vez de 4. */
  compacto?: boolean
  /** Filas de un texto largo (con `multilinea`), en vez de las 4 de siempre. */
  filas?: number
  /** Campo "en el sitio" (nombre y descripción de una etapa): sin rótulo a la vista ni borde, se resalta al pasar el mouse y al enfocar. `entrada` son las clases del campo; `autoAncho` lo hace crecer con lo escrito. */
  enLinea?: { entrada: string; raiz?: string; autoAncho?: boolean }
  /** Rótulo a la izquierda y campo corto a la derecha, en un solo renglón (el texto del total en el resumen). */
  enFila?: boolean
}

/**
 * Campo que se guarda solo al salir de él: nunca hay un botón "Guardar". Vacío se guarda como null.
 * Si el guardado falla se conserva lo escrito, se marca el campo y se reintenta en la siguiente salida; mientras el campo tiene
 * el foco (o cambios sin guardar) no se pisa con el valor que llega de afuera.
 */
export function CampoGuardado({ etiqueta, valor, onGuardar, tipo = 'text', multilinea, requerido, validar, ayuda, placeholder, compacto, filas, enLinea, enFila }: PropsCampo) {
  const [texto, setTexto] = useState(valor ?? '')
  const [error, setError] = useState('')
  const [pendiente, setPendiente] = useState(false) // fallo o dato inválido sin resolver: sigue aunque el mensaje rojo se borre al escribir
  useAvisoSiHayPendiente(pendiente)
  const textoRef = useRef(texto)
  textoRef.current = texto
  const base = useRef(valor ?? '') // lo último que se sabe guardado
  const enfocado = useRef(false)
  const [cerrojo] = useState(crearCerrojo)
  const props = useRef({ requerido, validar, onGuardar })
  props.current = { requerido, validar, onGuardar }

  useEffect(() => {
    const sinCambios = textoRef.current.trim() === base.current
    base.current = valor ?? ''
    if (!enfocado.current && sinCambios) setTexto(valor ?? '')
  }, [valor])

  const alSalir = () => {
    enfocado.current = false
    return cerrojo.correr(async () => {
      const r = await salirDelCampo({ texto: textoRef.current, valor: base.current, ...props.current })
      if (r.tipo === 'guardado') base.current = r.texto
      setError(r.error)
      setPendiente(pendienteTrasSalir(r.tipo))
      // solo se limpian espacios; si ya se escribió otra cosa, se respeta (se revisa de nuevo al terminar)
      if (!enfocado.current && textoRef.current !== r.texto && textoRef.current.trim() === r.texto) setTexto(r.texto)
    })
  }

  const comunes = {
    value: texto, placeholder, onBlur: alSalir, onFocus: () => { enfocado.current = true }, 'aria-invalid': error ? true : undefined,
    onChange: (e: { target: { value: string } }) => { const v = e.target.value; setTexto(v); setError(''); setPendiente((p) => pendienteTrasEscribir(p, v, base.current)) },
  }
  if (enLinea) {
    return (
      <div className={`flex min-w-0 flex-col ${enLinea.raiz ?? ''}`}>
        <label className="block max-w-full">
          <span className="sr-only">{etiqueta}</span>
          <input className={`h-11 max-w-full rounded-[12px] border-0 bg-transparent px-2 outline-none transition-colors hover:bg-texto/[0.05] focus:bg-superficie focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accion aria-[invalid=true]:bg-alerta-fondo ${enLinea.entrada}`}
            style={enLinea.autoAncho ? { width: `calc(${Math.max(4, (texto || placeholder || '').length)}ch * 0.92 + 1.25rem)` } : undefined} type={tipo} {...comunes} />
        </label>
        {error && <span role="alert" className="px-2 text-sm text-alerta">{error}</span>}
      </div>
    )
  }
  if (enFila) {
    return (
      <div className="flex flex-col gap-1.5">
        <label className="flex items-center gap-4">
          <span className="min-w-0 flex-1 text-[13px] leading-[18px] text-secundario">{etiqueta}</span>
          <input className={`${campo.replace('w-full ', '')} w-[148px] flex-none`} type={tipo} {...comunes} />
        </label>
        {error ? <span role="alert" className="text-sm text-alerta">{error}</span> : ayuda && <span className="text-xs leading-[17px] text-terciario">{ayuda}</span>}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm text-secundario">{etiqueta}</span>
        {multilinea
          ? <textarea className={`${campo} h-auto ${filas ? '' : compacto ? 'min-h-16' : 'min-h-24'} py-2.5 leading-relaxed`} rows={filas ?? (compacto ? 2 : 4)} {...comunes} />
          : <input className={campo} type={tipo} {...comunes} />}
      </label>
      {error ? <span role="alert" className="text-sm text-alerta">{error}</span> : ayuda && <span className="text-sm text-secundario">{ayuda}</span>}
    </div>
  )
}

/**
 * Precio editable en la fila: se escribe solo con dígitos y se guarda al salir del campo. Se sale del modo edición solo si se guardó:
 * si falla, queda lo escrito con el error y se reintenta en la próxima salida. Salir mientras responde otro guardado no lanza uno nuevo.
 */
export function MontoEditable({ etiqueta, valor, onGuardar, formato = formatearMonto, minimo, ancho = 'w-36', confirmar, pozo }: {
  etiqueta: string
  valor: number
  onGuardar: (n: number) => Promise<boolean>
  /** Cómo se ve fuera de edición (colones por defecto; un número a secas para cantidades y meses). */
  formato?: (n: number) => string
  minimo?: number
  ancho?: string
  /** Pregunta antes de guardar un monto distinto del guardado; si dice que no, no se guarda y el campo vuelve al valor anterior. */
  confirmar?: (n: number) => boolean
  /** Campo "pozo" de las líneas del plan: sin borde, del color de la hoja (sobre un bloque blanco); con el mouse encima o enfocado, se marca. */
  pozo?: boolean
}) {
  const [texto, setTexto] = useState<string | null>(null) // null = no se está editando
  const [error, setError] = useState('')
  const [pendiente, setPendiente] = useState(false) // sigue aunque el mensaje rojo se borre al escribir
  useAvisoSiHayPendiente(pendiente)
  const ref = useRef<HTMLInputElement>(null)
  const textoRef = useRef(texto)
  textoRef.current = texto
  const base = useRef(valor) // lo último que se sabe guardado
  useEffect(() => { base.current = valor }, [valor])
  const guardarRef = useRef(onGuardar)
  guardarRef.current = onGuardar
  const [cerrojo] = useState(crearCerrojo)
  const negativo = useRef(false) // lo escrito traía un "-": no se guarda hasta corregirlo
  const editando = texto !== null
  // Al entrar se cambia ₡75.000 por 75000 y recién ahí se selecciona todo (si no, lo escrito se pega al final).
  useEffect(() => { if (editando) ref.current?.select() }, [editando])

  const alSalir = () => cerrojo.correr(async () => {
    const escrito = textoRef.current
    if (escrito === null) return
    if (negativo.current) { setError(problemaDeMonto(escrito) ?? MENSAJE_NEGATIVO); setPendiente(true); return }
    if (confirmar && escrito !== '' && Number(escrito) !== base.current && Number(escrito) <= MAX_PRECIO && !confirmar(Number(escrito))) { setTexto(null); setError(''); setPendiente(false); return }
    const r = await salirDelPrecio({ texto: escrito, valor: base.current, minimo, onGuardar: (n) => guardarRef.current(n) })
    if (r.tipo === 'guardado') base.current = Number(escrito)
    setError(r.error)
    setPendiente(pendienteTrasSalir(r.tipo))
    const listo = r.tipo === 'guardado' || r.tipo === 'sin-cambio'
    if (listo && document.activeElement !== ref.current && textoRef.current === escrito) setTexto(null)
  })

  return (
    <div className="flex flex-col items-end gap-1">
      <input ref={ref} aria-label={etiqueta} aria-invalid={error ? true : undefined} inputMode="numeric" autoComplete="off"
        className={pozo
          ? `num h-11 ${ancho} rounded-[12px] border bg-fondo px-3 text-right outline-none hover:border-linea focus:border-accion focus:bg-superficie focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] disabled:border-transparent disabled:bg-transparent disabled:text-secundario ${error ? 'border-alerta' : 'border-transparent'}`
          : `num h-11 ${ancho} rounded-[12px] border bg-superficie px-3 text-right outline-none focus:border-accion focus:shadow-[0_0_0_3px_rgba(13,52,183,0.22)] disabled:border-linea disabled:bg-black/[0.03] disabled:text-secundario ${error ? 'border-alerta' : 'border-campo'}`}
        value={texto ?? formato(valor)}
        onFocus={() => { if (texto === null) setTexto(String(base.current)) }}
        onChange={(e) => { const { texto: t, negativo: neg } = limpiarMonto(e.target.value); negativo.current = neg; setTexto(t); setError(problemaDeMonto(t) ?? ''); setPendiente((p) => neg || pendienteTrasEscribir(p, t, String(base.current))) }}
        onBlur={alSalir}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      {error && <span role="alert" className="max-w-56 text-right text-sm text-alerta">{error}</span>}
    </div>
  )
}

/**
 * Si una pantalla que se baja al abrirla (carga lazy) no llega por falta de internet, dice qué pasó y deja reintentar en vez de dejar la página en blanco.
 * Reintentar recarga la página: el navegador recuerda un módulo que falló y no lo vuelve a pedir (se probó), y aquí no hay nada sin guardar.
 */
export class PantallaConError extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() { return { fallo: true } }
  render() {
    if (!this.state.fallo) return this.props.children
    return (
      <div role="alert" className="flex flex-col items-start gap-4 rounded-[16px] bg-alerta-fondo px-4 py-3 text-alerta">
        <p>No pudimos cargar esta pantalla. Revise su internet e intente de nuevo.</p>
        <button className={botonSecundario} onClick={() => window.location.reload()}>Reintentar</button>
      </div>
    )
  }
}

/** Un plan que no se encuentra: no existe o la persona no tiene acceso (no es un fallo de internet). */
export const PlanNoExiste = () => (
  <><p className="text-secundario">Este plan no existe o usted no tiene acceso a él.</p><a className="mt-4 inline-block underline" href="#/planes">Ver la lista de planes</a></>
)
/** El código de Postgres de un identificador mal escrito: para la base eso es "no existe", no un fallo de red. */
export const esIdInvalido = (error: { code?: string } | null) => error?.code === '22P02'
